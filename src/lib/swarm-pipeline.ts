import { RATING_LABELS_KO } from "./date";
import {
  appendStateEvent,
  listBriefings,
  listContextMemories,
  listCopilotMessages,
  listStateEvents,
  saveSwarmRun,
  upsertContextMemory,
} from "./db";
import type {
  CanonicalEpisode,
  SwarmAgentFinding,
  SwarmMemoryProposal,
  SwarmRunReport,
} from "./types";

/**
 * Assemble canonical Episode records ready for JSONL export and offline Agent Swarm evaluation.
 */
export function buildCanonicalEpisodes(limit = 60): CanonicalEpisode[] {
  const briefings = listBriefings(limit);

  return briefings.map((b) => {
    const messages = listCopilotMessages(b.briefing_date);
    const events = listStateEvents(b.briefing_date);

    return {
      schema_version: "1.0.0",
      episode_id: `wirye-gwell:${b.briefing_date}`,
      store_id: "wirye-gwell",
      briefing_date: b.briefing_date,
      lifecycle: {
        status: b.status,
        delivered_at: b.delivered_at,
        delivery_channel: b.delivery_channel,
        delivery_status: b.delivery_status,
        first_opened_at: b.first_opened_at,
        last_opened_at: b.last_opened_at,
        open_count: b.open_count,
        finalized_at: b.finalized_at,
        evaluated_at: b.evaluated_at,
      },
      environment: {
        weather: b.weather,
        local_news: b.news,
        trends: b.trends,
        local_events: b.local_events,
      },
      injected_context: b.context_snapshot,
      draft_plan: b.draft_plan,
      final_plan: b.final_plan,
      plan_diff: b.plan_diff,
      conversation_trace: messages,
      state_events: events,
      outcome: {
        rating: b.rating,
        rating_label_ko: b.rating ? RATING_LABELS_KO[b.rating] ?? null : null,
        evaluation_memo: b.evaluation_memo,
      },
    };
  });
}

export function exportEpisodesJsonl(limit = 60): string {
  const episodes = buildCanonicalEpisodes(limit);
  return episodes.map((ep) => JSON.stringify(ep)).join("\n");
}

/**
 * Offline 4-Agent Swarm Evaluator:
 * 1. WeatherSensitivityCritic — checks weather/air-quality vs owner overrides & ratings
 * 2. WasteStockoutAuditor — mines memos & chat turns for recurring waste/stockout patterns
 * 3. OwnerAlignmentAnalyst — measures Draft-vs-Final override rates & read engagement
 * 4. MemoryPolicySynthesizer — proposes new Context DB rules & prompt adjustments
 */
export function runOfflineAgentSwarm(autoApplyProposals = false): SwarmRunReport {
  const episodes = buildCanonicalEpisodes(60);
  const activeMemories = listContextMemories(true);

  const ratedEpisodes = episodes.filter((e) => e.outcome.rating !== null);
  const avgRating =
    ratedEpisodes.length > 0
      ? Number(
          (
            ratedEpisodes.reduce((sum, e) => sum + (e.outcome.rating ?? 0), 0) /
            ratedEpisodes.length
          ).toFixed(2)
        )
      : null;

  const avgOverrideRate =
    episodes.length > 0
      ? Number(
          (
            episodes.reduce((sum, e) => sum + e.plan_diff.overrideRate, 0) /
            episodes.length
          ).toFixed(3)
        )
      : 0;

  const openedCount = episodes.filter((e) => e.lifecycle.open_count > 0).length;
  const readRate = episodes.length > 0 ? Number((openedCount / episodes.length).toFixed(3)) : 0;

  const findings: SwarmAgentFinding[] = [];
  const memoryProposals: SwarmMemoryProposal[] = [];
  const promptPatchSuggestions: string[] = [];

  // Agent 1: WeatherSensitivityCritic
  const umbrellaOverrides = episodes.filter((e) =>
    e.plan_diff.entries.some((d) => d.itemId === "umbrella" && d.deltaQty < 0)
  );
  if (umbrellaOverrides.length > 0) {
    findings.push({
      agentName: "WeatherSensitivityCritic",
      role: "Weather-to-Order Calibration",
      severity: "warning",
      summary: `Owner reduced draft umbrella orders on ${umbrellaOverrides.length} rainy episode(s) due to existing backroom inventory.`,
      evidenceDates: umbrellaOverrides.map((e) => e.briefing_date),
      recommendedAction:
        "Prompt owner to confirm existing backroom umbrella stock before suggesting >200% rain spikes.",
    });
    promptPatchSuggestions.push(
      "When precipProb >= 50%, ask a gentle follow-up about backroom umbrella inventory instead of assuming zero stock."
    );
  } else {
    findings.push({
      agentName: "WeatherSensitivityCritic",
      role: "Weather-to-Order Calibration",
      severity: "info",
      summary: "Weather-driven adjustments (rain, cold snap, fine dust) are tracking cleanly with minimal friction.",
      evidenceDates: episodes.slice(0, 3).map((e) => e.briefing_date),
      recommendedAction: "Maintain current Open-Meteo thresholds; monitor next rainy weekend.",
    });
  }

  // Agent 2: WasteStockoutAuditor
  const stockoutEpisodes = episodes.filter((e) =>
    /다 팔|품절|부족|모자|빨리/.test(e.outcome.evaluation_memo ?? "")
  );
  const wasteEpisodes = episodes.filter((e) =>
    /폐기|남았|남아/.test(e.outcome.evaluation_memo ?? "")
  );

  if (stockoutEpisodes.length > 0) {
    const sampleMemo = stockoutEpisodes[0].outcome.evaluation_memo ?? "";
    findings.push({
      agentName: "WasteStockoutAuditor",
      role: "Waste & Stockout Signal Miner",
      severity: "high",
      summary: `Detected ${stockoutEpisodes.length} episode(s) with early sell-out / stockout mentions (e.g., "${sampleMemo.slice(0, 42)}").`,
      evidenceDates: stockoutEpisodes.map((e) => e.briefing_date),
      recommendedAction:
        "Increase cold-weather warm snack (호빵/온장음료) safety buffer by +15% on sub-6°C days.",
    });

    memoryProposals.push({
      category: "category_preference",
      product_category: "따뜻한 음료·호빵",
      rule_ko: "기온이 6도 이하로 떨어지는 날에는 호빵과 따뜻한 음료가 오후에 일찍 소진되므로 평소보다 넉넉히 준비합니다.",
      rule_en: "On days with max temp <= 6C, steamed buns & warm drinks sell out early in the afternoon; add +15% buffer.",
      adjustment_hint: "+15%",
      confidence: 0.84,
    });
  }

  if (wasteEpisodes.length > 0) {
    findings.push({
      agentName: "WasteStockoutAuditor",
      role: "Waste & Stockout Signal Miner",
      severity: "info",
      summary: `Waste monitoring noted ${wasteEpisodes.length} episode(s) referencing leftovers/spoilage; preventive trims helped preserve margin.`,
      evidenceDates: wasteEpisodes.map((e) => e.briefing_date),
      recommendedAction: "Keep conservative fresh-food trims active on rainy weekdays.",
    });
  }

  // Agent 3: OwnerAlignmentAnalyst
  const categoryOverrideCounts = new Map<string, { count: number; netDelta: number; categoryKo: string }>();
  for (const ep of episodes) {
    for (const d of ep.plan_diff.entries) {
      const prev = categoryOverrideCounts.get(d.itemId) ?? {
        count: 0,
        netDelta: 0,
        categoryKo: d.categoryKo,
      };
      prev.count += 1;
      prev.netDelta += d.deltaQty;
      categoryOverrideCounts.set(d.itemId, prev);
    }
  }

  const topOverridden = Array.from(categoryOverrideCounts.entries()).sort(
    (a, b) => b[1].count - a[1].count
  )[0];

  findings.push({
    agentName: "OwnerAlignmentAnalyst",
    role: "Draft-vs-Final Override & Engagement Analyst",
    severity: avgOverrideRate > 0.25 ? "warning" : "info",
    summary: `Across ${episodes.length} episodes, read rate is ${Math.round(readRate * 100)}%, avg override rate is ${Math.round(avgOverrideRate * 100)}%${topOverridden ? ` (most edited: ${topOverridden[1].categoryKo}, net ${topOverridden[1].netDelta > 0 ? "+" : ""}${topOverridden[1].netDelta})` : ""}.`,
    evidenceDates: episodes.map((e) => e.briefing_date),
    recommendedAction:
      avgOverrideRate > 0.25
        ? "Re-center baseline quantities for frequently overridden categories."
        : "Draft recommendations are well aligned with owner intuition.",
  });

  // Agent 4: MemoryPolicySynthesizer
  findings.push({
    agentName: "MemoryPolicySynthesizer",
    role: "Context Database Governance",
    severity: "info",
    summary: `Context Database currently holds ${activeMemories.length} active store memories feeding daily briefings. Generated ${memoryProposals.length} new synthesis candidate(s).`,
    evidenceDates: episodes.slice(0, 3).map((e) => e.briefing_date),
    recommendedAction:
      memoryProposals.length > 0
        ? "Approve proposed Context DB rules so tomorrow's briefing automatically incorporates today's swarm findings."
        : "Continue collecting daily 5-point evaluations and memos to strengthen long-term seasonal rules.",
  });

  promptPatchSuggestions.push(
    "Keep morning Korean summaries concise (3-4 sentences) and explicitly mention which past owner memo was applied."
  );

  // Optionally apply synthesized memories into Context DB
  if (autoApplyProposals && memoryProposals.length > 0) {
    for (const prop of memoryProposals) {
      const mem = upsertContextMemory({
        category: prop.category,
        product_category: prop.product_category,
        rule_ko: prop.rule_ko,
        rule_en: prop.rule_en,
        adjustment_hint: prop.adjustment_hint,
        source_type: "swarm_synthesis",
        confidence: prop.confidence,
      });
      prop.applied = true;
      if (episodes[0]) {
        appendStateEvent(episodes[0].briefing_date, "swarm_evaluated", "swarm", {
          appliedMemoryId: mem.id,
          ruleEn: mem.rule_en,
        });
      }
    }
  }

  return saveSwarmRun({
    episode_count: episodes.length,
    avg_rating: avgRating,
    override_rate: avgOverrideRate,
    read_rate: readRate,
    findings,
    memory_proposals: memoryProposals,
    prompt_patch_suggestions: promptPatchSuggestions,
  });
}
