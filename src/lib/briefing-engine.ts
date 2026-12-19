import { getKstDateString, nowIso } from "./date";
import {
  appendStateEvent,
  getBriefingByDate,
  getDb,
  getStoreById,
  listContextMemories,
} from "./db";
import { ingestEvaluationFeedback, ingestPlanOverrideFeedback } from "./memory-ingestor";
import { computeDeltaPercent, computeDirectionKo, computePlanDiff } from "./plan-diff";
import { fetchAndMergeUpcomingLocalEvents } from "./providers/local-events";
import { fetchWiryeLocalNews } from "./providers/news";
import { generateBriefingPlanAndSummaryWithLlm } from "./providers/llm";
import { fetchTrendingConviniItems } from "./providers/trends";
import { fetchWeatherForCoords, fetchWiryeWeather } from "./providers/weather";
import {
  DEFAULT_STORE_ID,
  type ContextMemory,
  type DailyBriefing,
  type LocalEventItem,
  type LocalNewsItem,
  type OrderPlanItem,
  type TrendingItem,
  type WeatherBundle,
} from "./types";

interface BaseCatalogItem {
  id: string;
  categoryKo: string;
  categoryEn: string;
  baseQty: number;
  unitKo: string;
}

const BASE_CATALOG: BaseCatalogItem[] = [
  { id: "kimbap", categoryKo: "김밥·삼각김밥", categoryEn: "Kimbap & Triangle Kimbap", baseQty: 24, unitKo: "개" },
  { id: "bento", categoryKo: "도시락·샌드위치", categoryEn: "Bento & Sandwiches", baseQty: 14, unitKo: "개" },
  { id: "warm_snack", categoryKo: "따뜻한 음료·호빵", categoryEn: "Warm Drinks & Steamed Buns", baseQty: 16, unitKo: "개" },
  { id: "cold_drink", categoryKo: "시원한 음료·생수", categoryEn: "Cold Drinks & Water", baseQty: 24, unitKo: "개" },
  { id: "umbrella", categoryKo: "우산·우비", categoryEn: "Umbrellas & Raincoats", baseQty: 2, unitKo: "개" },
  { id: "mask", categoryKo: "마스크·휴지", categoryEn: "Masks & Tissues", baseQty: 6, unitKo: "개" },
  { id: "snacks", categoryKo: "간식·과자", categoryEn: "Snacks & Confectionery", baseQty: 22, unitKo: "개" },
];

function buildDraftPlan(
  weather: WeatherBundle,
  news: LocalNewsItem[],
  memories: ContextMemory[]
): OrderPlanItem[] {
  const today = weather.days[0];
  const tomorrow = weather.days[1];
  const air = weather.airQuality;

  const isRainSoon = (today?.precipProb ?? 0) >= 50 || (tomorrow?.precipProb ?? 0) >= 60;
  const isCold = (today?.tempMax ?? 10) <= 7 || (today?.tempMin ?? 2) <= 0;
  const isWarm = (today?.tempMax ?? 10) >= 22;
  const isPoorAir = air.gradeKo === "나쁨" || air.gradeKo === "매우 나쁨";
  const hasEventNews = news.some((n) => n.impactTagKo === "행사" || n.impactTagKo === "학교");

  return BASE_CATALOG.map((cat) => {
    let multiplier = 1.0;
    const reasons: string[] = [];
    const appliedMemoryIds: number[] = [];

    // Weather-driven adjustments
    if (cat.id === "umbrella") {
      if (isRainSoon) {
        multiplier += 2.5;
        reasons.push("오늘이나 내일 비 소식이 있어 넉넉히 준비합니다");
      } else {
        reasons.push("비 소식이 적어 기본 재고만 유지합니다");
      }
    }

    if (cat.id === "warm_snack") {
      if (isCold) {
        multiplier += 0.25;
        reasons.push(`아침·낮 기온이 쌀쌀해(${today?.tempMin ?? 0}°~${today?.tempMax ?? 6}°) 따뜻한 상품 수요가 높습니다`);
      } else if (isWarm) {
        multiplier -= 0.25;
        reasons.push("포근한 날씨라 따뜻한 간식은 줄입니다");
      }
    }

    if (cat.id === "cold_drink") {
      if (isWarm) {
        multiplier += 0.3;
        reasons.push("기온이 올라 시원한 음료와 생수 수요가 늘어납니다");
      } else if (isPoorAir) {
        multiplier += 0.15;
        reasons.push("미세먼지가 나빠 생수 찾는 손님이 늘어납니다");
      }
    }

    if (cat.id === "mask" && isPoorAir) {
      multiplier += 0.5;
      reasons.push(`미세먼지(${air.gradeKo})로 마스크와 휴지 수요가 올라갑니다`);
    }

    if ((cat.id === "snacks" || cat.id === "kimbap") && hasEventNews) {
      multiplier += 0.1;
      reasons.push("위례 광장·인근 학교 소식으로 오후 손님이 늘 수 있습니다");
    }

    // Closed-loop Context Database memory injection
    const matchingMemories = memories.filter(
      (m) => m.active === 1 && m.product_category === cat.categoryKo
    );

    for (const mem of matchingMemories.slice(0, 2)) {
      appliedMemoryIds.push(mem.id);
      if (mem.adjustment_hint === "+25%" || mem.adjustment_hint === "+20%") {
        multiplier += 0.18;
      } else if (mem.adjustment_hint === "+15%" || mem.adjustment_hint === "+10%") {
        multiplier += 0.1;
      } else if (mem.adjustment_hint === "-15%" || mem.adjustment_hint === "-10%") {
        multiplier -= 0.12;
      } else if (mem.adjustment_hint === "boost_rain" && isRainSoon) {
        multiplier += 0.2;
      }

      if (mem.source_type === "evaluation" || mem.source_type === "chat_correction") {
        reasons.push("지난 매장 기록을 반영했습니다");
      }
    }

    // Rainy day bento waste protection from memory
    if (cat.id === "bento" && isRainSoon) {
      const wasteMem = memories.find(
        (m) => m.active === 1 && m.category === "waste_pattern" && m.product_category === "도시락·샌드위치"
      );
      if (wasteMem && !appliedMemoryIds.includes(wasteMem.id)) {
        appliedMemoryIds.push(wasteMem.id);
        multiplier -= 0.15;
        reasons.push("비 오는 날 도시락 폐기 예방 기록을 반영했습니다");
      }
    }

    const clampedMult = Math.max(0.4, Math.min(4.0, multiplier));
    const suggestedQty = Math.max(1, Math.round(cat.baseQty * clampedMult));
    const deltaPercent = computeDeltaPercent(cat.baseQty, suggestedQty);
    const directionKo = computeDirectionKo(cat.baseQty, suggestedQty);

    const uniqueReasons = Array.from(new Set(reasons));
    const reasonKo =
      uniqueReasons.length > 0
        ? `${uniqueReasons.slice(0, 2).join(". ")}.`
        : "최근 판매 흐름에 맞춰 평소 수량을 유지합니다.";

    return {
      id: cat.id,
      categoryKo: cat.categoryKo,
      categoryEn: cat.categoryEn,
      baseQty: cat.baseQty,
      suggestedQty,
      unitKo: cat.unitKo,
      deltaPercent,
      directionKo,
      reasonKo,
      appliedMemoryIds,
    };
  });
}

function buildKoreanSummary(
  weather: WeatherBundle,
  news: LocalNewsItem[],
  plan: OrderPlanItem[],
  memories: ContextMemory[]
): string {
  const today = weather.days[0];
  const tomorrow = weather.days[1];
  const air = weather.airQuality;

  const increaseItems = plan
    .filter((p) => p.directionKo === "늘리기")
    .map((p) => p.categoryKo)
    .slice(0, 3);
  const decreaseItems = plan
    .filter((p) => p.directionKo === "줄이기")
    .map((p) => p.categoryKo)
    .slice(0, 2);

  const parts: string[] = [];

  if (today) {
    parts.push(
      `오늘 위례 지웰푸르지오 일대 날씨는 ${today.conditionKo}이며 기온은 최저 ${today.tempMin}도, 최고 ${today.tempMax}도입니다.`
    );
  }

  if (tomorrow && tomorrow.precipProb >= 50) {
    parts.push(
      `내일 ${tomorrow.conditionKo} 소식(강수 확률 ${tomorrow.precipProb}%)이 있어 미리 대비하시면 좋습니다.`
    );
  }

  if (air.gradeKo === "나쁨" || air.gradeKo === "매우 나쁨") {
    parts.push(`미세먼지가 '${air.gradeKo}' 수준이라 마스크와 생수 준비를 권해 드립니다.`);
  } else {
    parts.push(`미세먼지는 '${air.gradeKo}' 수준으로 무난합니다.`);
  }

  if (increaseItems.length > 0) {
    parts.push(`오늘은 ${increaseItems.join(", ")} 위주로 넉넉히 챙기시는 편이 좋겠습니다.`);
  }

  if (decreaseItems.length > 0) {
    parts.push(`${decreaseItems.join(", ")} 품목은 폐기를 줄이기 위해 평소보다 조금 가볍게 잡았습니다.`);
  }

  const learnedCount = memories.filter(
    (m) => m.active === 1 && (m.source_type === "evaluation" || m.source_type === "chat_correction" || m.source_type === "plan_override")
  ).length;
  if (learnedCount > 0) {
    parts.push(`사장님께서 남겨 주신 지난 매장 기록 ${learnedCount}건을 오늘 추천에 함께 반영했습니다.`);
  }

  if (news.length > 0 && news[0].impactTagKo === "행사") {
    parts.push(`주변 행사 소식("${news[0].title.slice(0, 28)}")도 참고해 오후 간식 수량을 살폈습니다.`);
  }

  return parts.join(" ");
}

function buildDeterministicRecommendationsKo(
  weather: WeatherBundle,
  trends: TrendingItem[],
  localEvents: LocalEventItem[],
  plan: OrderPlanItem[]
): string[] {
  const recs: string[] = [];
  const today = weather.days[0];
  const tomorrow = weather.days[1];
  const air = weather.airQuality;

  if ((today?.precipProb ?? 0) >= 50 || (tomorrow?.precipProb ?? 0) >= 60) {
    recs.push("비 소식이 있어 입구 우산과 따뜻한 음료 재고를 먼저 살펴 두시는 편이 좋습니다.");
    recs.push("비 오는 날에는 도시락·샌드위치 폐기가 남기 쉬우니 신선식품은 알뜰하게 잡으세요.");
  } else if ((today?.tempMax ?? 10) <= 7) {
    recs.push("낮에도 쌀쌀한 날씨라 호빵·온장고 따뜻한 음료 수요가 꾸준히 이어질 전망입니다.");
  } else if ((today?.tempMax ?? 10) >= 22) {
    recs.push("기온이 포근해 휴먼링 산책객과 위례도서관 방문객을 위한 시원한 생수·음료를 넉넉히 준비해 보세요.");
  }

  if (air.gradeKo === "나쁨" || air.gradeKo === "매우 나쁨") {
    recs.push(`미세먼지가 '${air.gradeKo}' 수준이라 마스크와 생수를 눈에 잘 띄게 챙겨 두세요.`);
  }

  if (localEvents.length > 0) {
    const topEvent = localEvents[0];
    recs.push(`[${topEvent.place_ko} · ${topEvent.title_ko}] ${topEvent.summary_ko}`);
  }

  const boosted = plan
    .filter((p) => p.directionKo === "늘리기")
    .map((p) => p.categoryKo)
    .slice(0, 3);
  if (boosted.length > 0) {
    recs.push(`지웰푸르지오 입주민 출퇴근과 위례도서관·오후 간식 시간대에 맞춰 ${boosted.join(", ")} 품목을 여유 있게 준비해 보세요.`);
  }

  if (trends.length > 0) {
    recs.push(`요즘 화제인 '${trends[0].titleKo.slice(0, 34)}' 관련 유행 간식·신상 재고도 함께 확인해 보세요.`);
  }

  return recs.slice(0, 5);
}

export function buildDeterministicTomorrowNotesKo(
  weather: WeatherBundle,
  localEvents: LocalEventItem[]
): string[] {
  const notes: string[] = [];
  const today = weather.days[0];
  const tomorrow = weather.days[1];

  if (tomorrow) {
    if (tomorrow.precipProb >= 50) {
      notes.push(
        `내일 ${tomorrow.conditionKo} 예보(강수 확률 ${tomorrow.precipProb}%)가 있어 우산·따뜻한 음료를 미리 챙기고 신선식품 폐기에 유의해 주세요.`
      );
    } else if (today && tomorrow.tempMax - today.tempMax <= -4) {
      notes.push(
        `내일은 오늘보다 낮 기온이 크게 내려가(${tomorrow.tempMin}도~${tomorrow.tempMax}도) 호빵·온장고 따뜻한 음료 수요가 늘어날 수 있습니다.`
      );
    } else if (today && tomorrow.tempMax - today.tempMax >= 4) {
      notes.push(
        `내일은 오늘보다 포근해져(${tomorrow.tempMin}도~${tomorrow.tempMax}도) 시원한 음료와 생수 회전이 빨라질 전망입니다.`
      );
    } else {
      notes.push(
        `내일 날씨는 ${tomorrow.conditionKo}(${tomorrow.tempMin}도~${tomorrow.tempMax}도, 강수 확률 ${tomorrow.precipProb}%)로 무난해 평소 인기 품목 위주로 안정적으로 준비해 보세요.`
      );
    }

    const tomorrowEvents = localEvents.filter((ev) => ev.event_date === tomorrow.date);
    for (const ev of tomorrowEvents.slice(0, 2)) {
      notes.push(`[내일 일정 · ${ev.place_ko} ${ev.title_ko}] ${ev.summary_ko}`);
    }

    // Check if tomorrow is Saturday (6) or Sunday (0)
    const [y, m, d] = tomorrow.date.split("-").map(Number);
    if (y && m && d) {
      const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
      if (dow === 6 || dow === 0) {
        notes.push(
          "내일은 주말이라 스타필드시티 위례·휴먼링 산책객과 가족 단위 간식·주류·생수 수요가 평소보다 올라갈 수 있습니다."
        );
      } else if (dow === 1) {
        notes.push(
          "내일은 월요일 출근·등교 시작일이라 아침 커피, 삼각김밥, 간편 아침 식사류를 여유 있게 맞춰 두세요."
        );
      }
    }
  }

  return notes.slice(0, 3);
}

const inFlightBriefings = new Map<string, Promise<DailyBriefing>>();

async function generateAndPersistBriefing(
  dateStr: string,
  forceRegenerate: boolean,
  storeId = DEFAULT_STORE_ID
): Promise<DailyBriefing> {
  const existing = getBriefingByDate(dateStr, storeId);
  if (existing && !forceRegenerate) {
    return existing;
  }

  const store = getStoreById(storeId);
  const weatherPromise =
    store && storeId !== DEFAULT_STORE_ID
      ? fetchWeatherForCoords(store.lat, store.lon, store.address_ko, store.store_name_en)
      : fetchWiryeWeather();

  const [weather, news, trends, localEvents] = await Promise.all([
    weatherPromise,
    fetchWiryeLocalNews(),
    fetchTrendingConviniItems(),
    fetchAndMergeUpcomingLocalEvents(dateStr, forceRegenerate),
  ]);
  const activeMemories = listContextMemories(true, storeId);
  const baselinePlan = buildDraftPlan(weather, news, activeMemories);
  const deterministicSummaryKo = buildKoreanSummary(weather, news, baselinePlan, activeMemories);
  const deterministicRecsKo = buildDeterministicRecommendationsKo(
    weather,
    trends,
    localEvents,
    baselinePlan
  );
  const deterministicTomorrowNotesKo = buildDeterministicTomorrowNotesKo(weather, localEvents);

  const llmOutcome = await generateBriefingPlanAndSummaryWithLlm({
    briefingDate: dateStr,
    weather,
    news,
    trends,
    localEvents,
    baselinePlan,
    memories: activeMemories,
  });

  let draftPlan = baselinePlan;
  let planEngine: "gemini" | "openai" | "deterministic" = "deterministic";
  if (llmOutcome.result && llmOutcome.result.planAdjustments.length > 0) {
    const adjMap = new Map(llmOutcome.result.planAdjustments.map((a) => [a.itemId, a]));
    draftPlan = baselinePlan.map((item) => {
      const adj = adjMap.get(item.id);
      if (!adj) return item;
      return {
        ...item,
        suggestedQty: adj.suggestedQty,
        deltaPercent: computeDeltaPercent(item.baseQty, adj.suggestedQty),
        directionKo: computeDirectionKo(item.baseQty, adj.suggestedQty),
        reasonKo: adj.reasonKo,
      };
    });
    planEngine = llmOutcome.result.provider;
  }

  const summaryKo = llmOutcome.result?.summaryKo ?? deterministicSummaryKo;
  const recommendationsKo =
    llmOutcome.result && llmOutcome.result.recommendationsKo.length > 0
      ? llmOutcome.result.recommendationsKo
      : deterministicRecsKo;
  const tomorrowNotesKo =
    llmOutcome.result && llmOutcome.result.tomorrowNotesKo.length > 0
      ? llmOutcome.result.tomorrowNotesKo
      : deterministicTomorrowNotesKo;
  const summaryEngine = llmOutcome.result?.provider ?? "deterministic";
  const llmFallbackReason = llmOutcome.fallbackReason;
  const planDiff = computePlanDiff(draftPlan, draftPlan);
  const contextSnapshot = activeMemories.slice(0, 12).map((m) => ({
    id: m.id,
    category: m.category,
    rule_ko: m.rule_ko,
    rule_en: m.rule_en,
    confidence: m.confidence,
  }));

  const db = getDb();
  const ts = nowIso();
  const latestExisting = getBriefingByDate(dateStr, storeId);
  const briefingId = storeId === DEFAULT_STORE_ID ? dateStr : `${storeId}:${dateStr}`;

  if (latestExisting && forceRegenerate) {
    db.prepare(
      `UPDATE daily_briefings
       SET status = 'delivered', weather_json = ?, news_json = ?, trends_json = ?,
           local_events_json = ?, summary_ko = ?, recommendations_ko_json = ?,
           tomorrow_notes_ko_json = ?,
           context_snapshot_json = ?, draft_plan_json = ?, current_plan_json = ?,
           final_plan_json = NULL, plan_diff_json = ?, finalized_at = NULL, updated_at = ?
       WHERE store_id = ? AND briefing_date = ?`
    ).run(
      JSON.stringify(weather),
      JSON.stringify(news),
      JSON.stringify(trends),
      JSON.stringify(localEvents),
      summaryKo,
      JSON.stringify(recommendationsKo),
      JSON.stringify(tomorrowNotesKo),
      JSON.stringify(contextSnapshot),
      JSON.stringify(draftPlan),
      JSON.stringify(draftPlan),
      JSON.stringify(planDiff),
      ts,
      storeId,
      dateStr
    );
    appendStateEvent(
      dateStr,
      "generated",
      "admin",
      {
        regenerated: true,
        memoriesInjected: contextSnapshot.length,
        trendsCount: trends.length,
        localEventsCount: localEvents.length,
        summaryEngine,
        planEngine,
        ...(llmFallbackReason ? { llmFallbackReason } : {}),
      },
      storeId
    );
    appendStateEvent(dateStr, "delivered", "system", { channel: "morning_briefing" }, storeId);
  } else if (!latestExisting) {
    const insertRes = db.prepare(
      `INSERT OR IGNORE INTO daily_briefings (
        id, store_id, briefing_date, status, weather_json, news_json, trends_json, local_events_json,
        summary_ko, recommendations_ko_json, tomorrow_notes_ko_json,
        context_snapshot_json, draft_plan_json, current_plan_json, final_plan_json, plan_diff_json,
        first_opened_at, last_opened_at, open_count, finalized_at, rating, evaluation_memo, evaluated_at,
        created_at, updated_at
      ) VALUES (?, ?, ?, 'delivered', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, NULL, NULL, 0, NULL, NULL, NULL, NULL, ?, ?)`
    ).run(
      briefingId,
      storeId,
      dateStr,
      JSON.stringify(weather),
      JSON.stringify(news),
      JSON.stringify(trends),
      JSON.stringify(localEvents),
      summaryKo,
      JSON.stringify(recommendationsKo),
      JSON.stringify(tomorrowNotesKo),
      JSON.stringify(contextSnapshot),
      JSON.stringify(draftPlan),
      JSON.stringify(draftPlan),
      JSON.stringify(planDiff),
      ts,
      ts
    );

    if (Number(insertRes.changes) > 0) {
      appendStateEvent(
        dateStr,
        "generated",
        "system",
        {
          weatherSource: weather.source,
          newsCount: news.length,
          trendsCount: trends.length,
          localEventsCount: localEvents.length,
          memoriesInjected: contextSnapshot.length,
          summaryEngine,
          planEngine,
          ...(llmFallbackReason ? { llmFallbackReason } : {}),
        },
        storeId
      );
      appendStateEvent(
        dateStr,
        "delivered",
        "system",
        {
          channel: "morning_briefing",
          cutoffKo: store?.cutoff_time_ko ?? "오전 10시",
        },
        storeId
      );
    }
  }

  return getBriefingByDate(dateStr, storeId)!;
}

/**
 * Ensure today's (or a requested date's) briefing exists in SQLite.
 * Deduplicates concurrent calls (e.g., React Strict Mode double-mount) and uses
 * INSERT OR IGNORE so parallel requests never fail on the UNIQUE(store_id, briefing_date) constraint.
 */
export async function ensureDailyBriefing(
  dateStr = getKstDateString(0),
  forceRegenerate = false,
  storeId = DEFAULT_STORE_ID
): Promise<DailyBriefing> {
  const flightKey = `${storeId}:${dateStr}`;
  if (!forceRegenerate) {
    const existing = getBriefingByDate(dateStr, storeId);
    if (existing) return existing;

    const pending = inFlightBriefings.get(flightKey);
    if (pending) return pending;

    const promise = generateAndPersistBriefing(dateStr, false, storeId).finally(() => {
      inFlightBriefings.delete(flightKey);
    });
    inFlightBriefings.set(flightKey, promise);
    return promise;
  }

  return generateAndPersistBriefing(dateStr, true, storeId);
}

export function markBriefingOpened(
  dateStr: string,
  storeId = DEFAULT_STORE_ID
): DailyBriefing | null {
  const existing = getBriefingByDate(dateStr, storeId);
  if (!existing) return null;

  const db = getDb();
  const ts = nowIso();
  const nextStatus =
    existing.status === "generated" || existing.status === "delivered"
      ? "opened"
      : existing.status;

  db.prepare(
    `UPDATE daily_briefings
     SET status = ?, first_opened_at = COALESCE(first_opened_at, ?), last_opened_at = ?,
         open_count = open_count + 1, updated_at = ?
     WHERE store_id = ? AND briefing_date = ?`
  ).run(nextStatus, ts, ts, ts, storeId, dateStr);

  appendStateEvent(
    dateStr,
    "opened",
    "owner",
    {
      openCount: existing.open_count + 1,
      previousStatus: existing.status,
    },
    storeId
  );

  return getBriefingByDate(dateStr, storeId);
}

export function updateBriefingPlanItem(params: {
  briefingDate: string;
  itemId: string;
  newQty: number;
  reasonKo?: string;
  storeId?: string;
}): DailyBriefing | null {
  const storeId = params.storeId ?? DEFAULT_STORE_ID;
  const existing = getBriefingByDate(params.briefingDate, storeId);
  if (!existing) return null;

  const safeQty = Math.max(0, Math.min(200, Math.round(params.newQty)));
  let oldQty = safeQty;
  let itemNameKo = params.itemId;

  const updatedPlan: OrderPlanItem[] = existing.current_plan.map((item) => {
    if (item.id !== params.itemId) return item;
    oldQty = item.suggestedQty;
    itemNameKo = item.categoryKo;
    return {
      ...item,
      suggestedQty: safeQty,
      deltaPercent: computeDeltaPercent(item.baseQty, safeQty),
      directionKo: computeDirectionKo(item.baseQty, safeQty),
      reasonKo: params.reasonKo ?? item.reasonKo,
      ownerAdjusted: true,
    };
  });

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
  ).run(
    nextStatus,
    JSON.stringify(updatedPlan),
    JSON.stringify(planDiff),
    ts,
    storeId,
    params.briefingDate
  );

  appendStateEvent(
    params.briefingDate,
    "plan_override",
    "owner",
    {
      itemId: params.itemId,
      categoryKo: itemNameKo,
      oldQty,
      newQty: safeQty,
    },
    storeId
  );

  return getBriefingByDate(params.briefingDate, storeId);
}

export function finalizeBriefing(
  dateStr: string,
  storeId = DEFAULT_STORE_ID
): {
  briefing: DailyBriefing;
  ingestedMemories: ContextMemory[];
} | null {
  const existing = getBriefingByDate(dateStr, storeId);
  if (!existing) return null;

  const planDiff = computePlanDiff(existing.draft_plan, existing.current_plan);
  const db = getDb();
  const ts = nowIso();
  const nextStatus = existing.status === "evaluated" ? "evaluated" : "finalized";

  db.prepare(
    `UPDATE daily_briefings
     SET status = ?, final_plan_json = ?, plan_diff_json = ?, finalized_at = ?, updated_at = ?
     WHERE store_id = ? AND briefing_date = ?`
  ).run(
    nextStatus,
    JSON.stringify(existing.current_plan),
    JSON.stringify(planDiff),
    ts,
    ts,
    storeId,
    dateStr
  );

  appendStateEvent(
    dateStr,
    "finalized",
    "owner",
    {
      changedCount: planDiff.changedCount,
      overrideRate: planDiff.overrideRate,
    },
    storeId
  );

  // Closed-loop ingestion of significant Draft-vs-Final overrides
  const ingestedMemories = ingestPlanOverrideFeedback({
    briefingDate: dateStr,
    diffs: planDiff.entries,
  });

  return {
    briefing: getBriefingByDate(dateStr, storeId)!,
    ingestedMemories,
  };
}

export function evaluateBriefing(params: {
  briefingDate: string;
  rating: number;
  memo: string;
  storeId?: string;
}): {
  briefing: DailyBriefing;
  ingestedMemories: ContextMemory[];
} | null {
  const storeId = params.storeId ?? DEFAULT_STORE_ID;
  const existing = getBriefingByDate(params.briefingDate, storeId);
  if (!existing) return null;

  const safeRating = Math.max(1, Math.min(5, Math.round(params.rating)));
  const cleanMemo = params.memo.trim();
  const db = getDb();
  const ts = nowIso();

  // If owner evaluates before pressing finalize, lock current_plan as final_plan too
  const finalPlanJson = existing.final_plan
    ? JSON.stringify(existing.final_plan)
    : JSON.stringify(existing.current_plan);

  db.prepare(
    `UPDATE daily_briefings
     SET status = 'evaluated', final_plan_json = ?, finalized_at = COALESCE(finalized_at, ?),
         rating = ?, evaluation_memo = ?, evaluated_at = ?, updated_at = ?
     WHERE store_id = ? AND briefing_date = ?`
  ).run(finalPlanJson, ts, safeRating, cleanMemo, ts, ts, storeId, params.briefingDate);

  appendStateEvent(
    params.briefingDate,
    "evaluated",
    "owner",
    {
      rating: safeRating,
      memo: cleanMemo,
    },
    storeId
  );

  // Closed-loop ingestion into Context Database
  const ingestedMemories = ingestEvaluationFeedback({
    briefingDate: params.briefingDate,
    rating: safeRating,
    memo: cleanMemo,
  });

  return {
    briefing: getBriefingByDate(params.briefingDate, storeId)!,
    ingestedMemories,
  };
}

/**
 * Completely reset a day's briefing (clears plan overrides, chat history,
 * read tracking, evaluation/memo, and state events for that date & store) and
 * generates a brand-new briefing from current weather, news, and Context DB.
 */
export async function resetDailyBriefing(
  dateStr = getKstDateString(0),
  storeId = DEFAULT_STORE_ID
): Promise<DailyBriefing> {
  const db = getDb();
  inFlightBriefings.delete(`${storeId}:${dateStr}`);

  db.prepare("DELETE FROM copilot_messages WHERE store_id = ? AND briefing_date = ?").run(
    storeId,
    dateStr
  );
  db.prepare("DELETE FROM state_events WHERE store_id = ? AND briefing_date = ?").run(
    storeId,
    dateStr
  );
  db.prepare("DELETE FROM daily_briefings WHERE store_id = ? AND briefing_date = ?").run(
    storeId,
    dateStr
  );

  return ensureDailyBriefing(dateStr, false, storeId);
}

