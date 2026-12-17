import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { containsEnglishLetters } from "../src/lib/providers/llm";
import {
  buildPureKoreanPushMessage,
  resolveDeliveryProvider,
} from "../src/lib/providers/delivery";
import type { DailyBriefing } from "../src/lib/types";

function makeSampleBriefing(): DailyBriefing {
  return {
    id: "brief-2026-03-10",
    briefing_date: "2026-03-10",
    status: "generated",
    weather: {
      locationKo: "위례중앙광장",
      locationEn: "Wirye Central Plaza",
      source: "open-meteo",
      fetchedAt: "2026-03-10T06:00:00Z",
      days: [
        {
          date: "2026-03-10",
          labelKo: "오늘",
          tempMin: 1,
          tempMax: 7,
          precipProb: 60,
          precipMm: 4.2,
          weatherCode: 61,
          conditionKo: "비",
          conditionEn: "Rain",
        },
      ],
      airQuality: { pm10: 28, pm25: 14, gradeKo: "좋음", gradeEn: "Good", source: "open-meteo" },
    },
    news: [],
    trends: [],
    local_events: [],
    summary_ko: "오늘은 비가 예상되어 우산과 따뜻한 음료를 넉넉히 준비합니다.",
    recommendations_ko: [],
    tomorrow_notes_ko: [],
    context_snapshot: [],
    draft_plan: [],
    current_plan: [
      {
        id: "umbrella",
        categoryKo: "우산·우비",
        categoryEn: "Umbrellas & Raincoats",
        unitKo: "개",
        baseQty: 4,
        suggestedQty: 12,
        directionKo: "늘리기",
        deltaPercent: 200,
        reasonKo: "비 예보로 우산 수요가 늘 수 있습니다.",
        appliedMemoryIds: [],
      },
      {
        id: "warm_drink",
        categoryKo: "따뜻한 음료·호빵",
        categoryEn: "Warm Drinks & Steamed Buns",
        unitKo: "개",
        baseQty: 12,
        suggestedQty: 18,
        directionKo: "늘리기",
        deltaPercent: 50,
        reasonKo: "쌀쌀한 날씨로 따뜻한 음료가 잘 나갑니다.",
        appliedMemoryIds: [],
      },
    ],
    final_plan: null,
    plan_diff: { changedCount: 0, totalItems: 2, overrideRate: 0, entries: [] },
    delivered_at: null,
    delivery_channel: null,
    delivery_status: null,
    first_opened_at: null,
    last_opened_at: null,
    open_count: 0,
    finalized_at: null,
    rating: null,
    evaluation_memo: null,
    evaluated_at: null,
    created_at: "2026-03-10T06:00:00Z",
    updated_at: "2026-03-10T06:00:00Z",
  };
}

describe("providers/delivery", () => {
  const savedKeys = [
    "KAKAO_ALIMTALK_ENDPOINT",
    "KAKAO_ALIMTALK_API_KEY",
    "KAKAO_SENDER_KEY",
    "OWNER_PHONE_NUMBER",
    "DELIVERY_WEBHOOK_URL",
  ] as const;
  const backup = Object.fromEntries(savedKeys.map((k) => [k, process.env[k]]));

  afterEach(() => {
    for (const k of savedKeys) {
      if (backup[k] === undefined) delete process.env[k];
      else process.env[k] = backup[k];
    }
  });

  it("builds a 100% pure Korean morning push message with zero English words outside URL", () => {
    const briefing = makeSampleBriefing();
    const message = buildPureKoreanPushMessage(briefing, "https://convini-mate.example.com");

    assert.ok(message.includes("[위례지웰 편의점]"));
    assert.ok(message.includes("우산·우비"));
    assert.ok(message.includes("따뜻한 음료·호빵"));
    assert.ok(message.includes("오전 10시 발주 마감"));
    assert.ok(message.includes("바로 열기: https://convini-mate.example.com/"));

    // Strip the URL itself and verify every single remaining character has zero English letters
    const bodyWithoutUrl = message.replace(/https?:\/\/\S+/g, "");
    assert.equal(
      containsEnglishLetters(bodyWithoutUrl),
      false,
      `Found English letters in Korean push message body:\n${bodyWithoutUrl}`
    );
  });

  it("defaults to console_preview delivery provider when no delivery env vars are set", () => {
    for (const k of savedKeys) delete process.env[k];
    const provider = resolveDeliveryProvider();
    assert.equal(provider.name, "console-webhook");
    assert.equal(provider.channel, "console_preview");
  });
});
