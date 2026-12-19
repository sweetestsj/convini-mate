import { nowIso } from "./date";
import {
  appendStateEvent,
  getBriefingByDate,
  getDb,
  insertCopilotMessage,
  listContextMemories,
  upsertLocalEvent,
} from "./db";
import { detectProductCategory, ingestChatCorrection } from "./memory-ingestor";
import { computeDeltaPercent, computeDirectionKo, computePlanDiff } from "./plan-diff";
import { planCopilotTurnWithLlm } from "./providers/llm";
import { extractDatedEventFromOwnerChat } from "./providers/local-events";
import {
  DEFAULT_STORE_ID,
  type CopilotMessage,
  type DailyBriefing,
  type OrderPlanItem,
  type PlanDiffEntry,
} from "./types";

interface CopilotTurnResult {
  ownerMessage: CopilotMessage;
  assistantMessage: CopilotMessage;
  briefing: DailyBriefing;
  mutations: PlanDiffEntry[];
}

function parseKoreanQuantityHint(text: string): {
  exactQty?: number;
  deltaQty?: number;
  isHalf?: boolean;
  isDouble?: boolean;
} {
  // Exact quantity e.g. "5개로 맞춰줘", "3개만 넣을게", "10개로 해줘"
  const exactMatch = text.match(/(\d+)\s*(?:개|묶음|박스)\s*(?:만|으로|로)/);
  if (exactMatch) {
    return { exactQty: parseInt(exactMatch[1], 10) };
  }

  // Relative increase e.g. "5개 더", "3개 늘려", "4개 추가"
  const addMatch = text.match(/(\d+)\s*(?:개|묶음|박스)\s*(?:더|늘|추가|올)/);
  if (addMatch) {
    return { deltaQty: parseInt(addMatch[1], 10) };
  }

  // Relative decrease e.g. "3개 빼", "2개 줄여", "5개 덜"
  const subMatch = text.match(/(\d+)\s*(?:개|묶음|박스)\s*(?:빼|줄|덜|낮)/);
  if (subMatch) {
    return { deltaQty: -parseInt(subMatch[1], 10) };
  }

  if (/절반|반으로|반만/.test(text)) {
    return { isHalf: true };
  }

  if (/두\s*배|2배/.test(text)) {
    return { isDouble: true };
  }

  // Standalone number with waste/leftover context e.g. "어제 김밥이 3개 남았어"
  const leftoverMatch = text.match(/(\d+)\s*개\s*(?:남|폐기)/);
  if (leftoverMatch) {
    return { deltaQty: -parseInt(leftoverMatch[1], 10) };
  }

  return {};
}

export async function processCopilotMessage(params: {
  briefingDate: string;
  message: string;
  inputMode?: "text" | "voice";
  storeId?: string;
}): Promise<CopilotTurnResult | null> {
  const { briefingDate, message, inputMode = "text", storeId = DEFAULT_STORE_ID } = params;
  const trimmed = message.trim();
  if (!trimmed) return null;

  const existing = getBriefingByDate(briefingDate, storeId);
  if (!existing) return null;

  const ownerMessage = insertCopilotMessage({
    briefingDate,
    storeId,
    role: "owner",
    content: trimmed,
    inputMode,
  });

  // Closed-loop ingestion of owner chat corrections into Context DB
  const extractedMemories = ingestChatCorrection({
    briefingDate,
    message: trimmed,
  });

  // Also capture dated neighborhood/school/park events mentioned by 사장님 into local_events
  const extractedEvent = extractDatedEventFromOwnerChat(briefingDate, trimmed);
  if (extractedEvent) {
    try {
      upsertLocalEvent(extractedEvent);
    } catch {
      // Non-fatal
    }
  }

  const wantsReset = /원래대로|초기화|처음대로/.test(trimmed);
  const mutations: PlanDiffEntry[] = [];
  let updatedPlan: OrderPlanItem[] = [...existing.current_plan];
  let llmReplyKo: string | null = null;
  let copilotEngine: "gemini" | "openai" | "deterministic" = "deterministic";

  if (wantsReset) {
    updatedPlan = existing.draft_plan.map((item) => ({ ...item, ownerAdjusted: false }));
  } else {
    // Try optional LLM provider first (returns null immediately if no API key is configured)
    const llmTurn = await planCopilotTurnWithLlm({
      ownerMessage: trimmed,
      currentPlan: existing.current_plan,
      weather: existing.weather,
      trends: existing.trends,
      localEvents: existing.local_events,
      memories: listContextMemories(true, storeId),
    });

    if (llmTurn) {
      copilotEngine = llmTurn.provider;
      llmReplyKo = llmTurn.replyKo;
      const adjMap = new Map(llmTurn.adjustments.map((a) => [a.itemId, a]));

      updatedPlan = updatedPlan.map((item) => {
        const adj = adjMap.get(item.id);
        if (!adj || adj.newQty === item.suggestedQty) return item;

        const nextDir = computeDirectionKo(item.baseQty, adj.newQty);
        mutations.push({
          itemId: item.id,
          categoryKo: item.categoryKo,
          categoryEn: item.categoryEn,
          draftQty: item.suggestedQty,
          currentQty: adj.newQty,
          deltaQty: adj.newQty - item.suggestedQty,
          draftDirectionKo: item.directionKo,
          currentDirectionKo: nextDir,
        });

        return {
          ...item,
          suggestedQty: adj.newQty,
          deltaPercent: computeDeltaPercent(item.baseQty, adj.newQty),
          directionKo: nextDir,
          reasonKo: adj.reasonKo,
          ownerAdjusted: true,
        };
      });
    } else {
      // Zero-key deterministic Korean NLP fallback
      const qtyHint = parseKoreanQuantityHint(trimmed);
      const matchedCat = detectProductCategory(trimmed);
      const wantsDecrease =
        /줄여|줄이|빼|덜|폐기|남았|남아|재고.*많|창고.*남|안\s*팔|가볍게/.test(trimmed);
      const wantsIncrease =
        /늘려|늘리|추가|더\s*넣|더\s*시켜|넉넉|품절|다\s*팔|부족|운동회|행사|장터|축제|단체|많이/.test(
          trimmed
        );

      const targetIds = new Set<string>();

      if (matchedCat) {
        const found = updatedPlan.find((p) => p.categoryKo === matchedCat.productCategoryKo);
        if (found) targetIds.add(found.id);
      }

      if (targetIds.size === 0 && /운동회|소풍|행사|장터|축제|학교|학원|광장/.test(trimmed)) {
        targetIds.add("snacks");
        targetIds.add("cold_drink");
        targetIds.add("kimbap");
      }

      if (targetIds.size === 0 && /비|소나기|우산/.test(trimmed)) {
        targetIds.add("umbrella");
        targetIds.add("warm_snack");
      }
      if (targetIds.size === 0 && /추워|춥|한파|쌀쌀/.test(trimmed)) {
        targetIds.add("warm_snack");
      }
      if (targetIds.size === 0 && /미세먼지|황사/.test(trimmed)) {
        targetIds.add("mask");
        targetIds.add("cold_drink");
      }

      if (
        targetIds.size > 0 &&
        (wantsDecrease ||
          wantsIncrease ||
          qtyHint.exactQty !== undefined ||
          qtyHint.deltaQty !== undefined ||
          qtyHint.isHalf ||
          qtyHint.isDouble)
      ) {
        updatedPlan = updatedPlan.map((item) => {
          if (!targetIds.has(item.id)) return item;

          let newQty = item.suggestedQty;
          if (qtyHint.exactQty !== undefined) {
            newQty = qtyHint.exactQty;
          } else if (qtyHint.deltaQty !== undefined) {
            newQty = item.suggestedQty + qtyHint.deltaQty;
          } else if (qtyHint.isHalf) {
            newQty = Math.max(1, Math.round(item.suggestedQty / 2));
          } else if (qtyHint.isDouble) {
            newQty = Math.round(item.suggestedQty * 2);
          } else if (wantsDecrease && !wantsIncrease) {
            const step = Math.max(2, Math.round(item.suggestedQty * 0.2));
            newQty = item.suggestedQty - step;
          } else if (wantsIncrease) {
            const step = Math.max(2, Math.round(item.suggestedQty * 0.2));
            newQty = item.suggestedQty + step;
          }

          newQty = Math.max(0, Math.min(200, newQty));
          if (newQty === item.suggestedQty) return item;

          const nextDir = computeDirectionKo(item.baseQty, newQty);
          mutations.push({
            itemId: item.id,
            categoryKo: item.categoryKo,
            categoryEn: item.categoryEn,
            draftQty: item.suggestedQty,
            currentQty: newQty,
            deltaQty: newQty - item.suggestedQty,
            draftDirectionKo: item.directionKo,
            currentDirectionKo: nextDir,
          });

          return {
            ...item,
            suggestedQty: newQty,
            deltaPercent: computeDeltaPercent(item.baseQty, newQty),
            directionKo: nextDir,
            reasonKo: `사장님 말씀("${trimmed.slice(0, 26)}")을 바로 반영해 조정했습니다.`,
            ownerAdjusted: true,
          };
        });
      }
    }
  }

  // Persist updated plan and status
  const planDiff = computePlanDiff(existing.draft_plan, updatedPlan);
  const nextStatus =
    existing.status === "finalized" || existing.status === "evaluated"
      ? existing.status
      : "in_progress";

  const db = getDb();
  const ts = nowIso();
  db.prepare(
    `UPDATE daily_briefings
     SET status = ?, current_plan_json = ?, plan_diff_json = ?, updated_at = ?
     WHERE store_id = ? AND briefing_date = ?`
  ).run(nextStatus, JSON.stringify(updatedPlan), JSON.stringify(planDiff), ts, storeId, briefingDate);

  // Build warm, 100% pure Korean reply
  const replyParts: string[] = [];

  if (wantsReset) {
    replyParts.push("네, 오늘 발주 계획을 처음 추천드린 수량으로 깔끔하게 되돌려 놓았습니다.");
  } else if (llmReplyKo) {
    replyParts.push(llmReplyKo);
  } else if (mutations.length > 0) {
    const changeDescriptions = mutations.map((m) => {
      const verb = m.deltaQty > 0 ? "늘렸습니다" : "줄였습니다";
      return `${m.categoryKo}을(를) ${m.draftQty}개에서 ${m.currentQty}개로 ${verb}`;
    });
    replyParts.push(`네, 말씀하신 내용 바로 반영했습니다. ${changeDescriptions.join(", ")}.`);
  } else if (/날씨|기온|비|미세먼지/.test(trimmed)) {
    const today = existing.weather.days[0];
    const tomorrow = existing.weather.days[1];
    replyParts.push(
      `오늘 매장 주변 날씨는 ${today?.conditionKo ?? "맑음"}(최저 ${today?.tempMin ?? 0}도, 최고 ${today?.tempMax ?? 8}도), 미세먼지 '${existing.weather.airQuality.gradeKo}'입니다.`
    );
    if (tomorrow) {
      replyParts.push(
        `내일은 ${tomorrow.conditionKo}(강수 확률 ${tomorrow.precipProb}%) 예보가 있습니다. 미리 조정할 품목이 있으시면 편하게 말씀해 주세요.`
      );
    }
  } else if (/기억|기록|지난/.test(trimmed)) {
    const allMems = listContextMemories(true, storeId);
    const activeMems = allMems.slice(0, 3);
    replyParts.push(
      `현재 우리 매장 맞춤 기억 ${allMems.length}건을 참고하고 있습니다. 대표적으로 "${activeMems[0]?.rule_ko ?? "학원가 오후 수요 반영"}" 등이 반영되어 있습니다.`
    );
  } else {
    replyParts.push(
      "네, 말씀 잘 들었습니다. 수량을 바꾸고 싶은 품목 이름과 대략적인 방향(예: '김밥 3개 줄여줘', '내일 학교 행사 있어 간식 늘려줘')을 알려 주시면 바로 발주표에 반영해 드리겠습니다."
    );
  }

  if (extractedMemories.length > 0) {
    replyParts.push(
      `이번에 알려 주신 현장 내용도 매장 기억에 저장해 두어 다음 발주 추천부터 계속 반영하겠습니다.`
    );
  }

  const assistantMessage = insertCopilotMessage({
    briefingDate,
    storeId,
    role: "assistant",
    content: replyParts.join(" "),
    inputMode: "text",
    planMutations: mutations.length > 0 ? mutations : null,
    extractedMemories:
      extractedMemories.length > 0
        ? extractedMemories.map((m) => ({ id: m.id, rule_ko: m.rule_ko, rule_en: m.rule_en }))
        : null,
  });

  appendStateEvent(
    briefingDate,
    "copilot_turn",
    "owner",
    {
      inputMode,
      engine: copilotEngine,
      message: trimmed,
      mutationCount: mutations.length,
      ingestedMemoryIds: extractedMemories.map((m) => m.id),
    },
    storeId
  );

  return {
    ownerMessage,
    assistantMessage,
    briefing: getBriefingByDate(briefingDate, storeId)!,
    mutations,
  };
}
