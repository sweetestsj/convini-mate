import assert from "node:assert/strict";
import { describe, it } from "node:test";

process.env.CONVINI_DB_PATH = ":memory:";

const { listContextMemories, listStateEvents } = await import("../src/lib/db");
const {
  detectProductCategory,
  ingestChatCorrection,
  ingestEvaluationFeedback,
  ingestPlanOverrideFeedback,
} = await import("../src/lib/memory-ingestor");

describe("memory-ingestor", () => {
  it("detects product categories from Korean owner text", () => {
    assert.equal(detectProductCategory("오늘 삼각김밥이 많이 남았어요")?.productCategoryKo, "김밥·삼각김밥");
    assert.equal(detectProductCategory("도시락이 오후에 다 팔렸습니다")?.productCategoryKo, "도시락·샌드위치");
    assert.equal(detectProductCategory("호빵과 핫팩이 잘 나갔어요")?.productCategoryKo, "따뜻한 음료·호빵");
    assert.equal(detectProductCategory("아이스 커피랑 생수가 부족해요")?.productCategoryKo, "시원한 음료·생수");
    assert.equal(detectProductCategory("창고에 우산 재고가 넉넉합니다")?.productCategoryKo, "우산·우비");
    assert.equal(detectProductCategory("미세먼지 때문에 마스크 문의가 많았어요")?.productCategoryKo, "마스크·휴지");
    assert.equal(detectProductCategory("컵라면과 과자를 더 챙겨야 해요")?.productCategoryKo, "간식·과자");
    assert.equal(detectProductCategory("오늘은 날씨가 참 좋았습니다"), null);
  });

  it("ingests evaluation feedback for waste, stockout, local events, and low ratings", () => {
    const testDate = "2099-01-10";

    const lowRatingOnly = ingestEvaluationFeedback({
      briefingDate: testDate,
      rating: 2,
      memo: "   ",
    });
    assert.equal(lowRatingOnly.length, 1);
    assert.equal(lowRatingOnly[0].category, "owner_correction");

    const wasteAndEvent = ingestEvaluationFeedback({
      briefingDate: testDate,
      rating: 3,
      memo: "위례초 운동회였는데 김밥이 조금 남았습니다",
    });
    assert.ok(wasteAndEvent.some((m) => m.category === "waste_pattern"));
    assert.ok(wasteAndEvent.some((m) => m.category === "local_event"));

    const stockout = ingestEvaluationFeedback({
      briefingDate: testDate,
      rating: 4,
      memo: "호빵이 오후 3시에 다 팔렸어요",
    });
    assert.equal(stockout.length, 1);
    assert.equal(stockout[0].category, "category_preference");
    assert.equal(stockout[0].product_category, "따뜻한 음료·호빵");

    const events = listStateEvents(testDate);
    assert.ok(events.some((e) => e.event_type === "memory_ingested"));
  });

  it("ingests interactive chat corrections into Context DB", () => {
    const testDate = "2099-01-11";
    const memories = ingestChatCorrection({
      briefingDate: testDate,
      message: "내일 위례광장 행사 있어서 간식이 부족할 것 같아요",
    });
    assert.ok(memories.some((m) => m.category === "local_event"));
    assert.ok(memories.some((m) => m.category === "category_preference"));
    assert.ok(memories.every((m) => m.source_type === "chat_correction"));

    const stored = listContextMemories(true);
    assert.ok(stored.some((m) => m.source_date === testDate));
  });

  it("ingests significant draft-vs-final plan overrides and ignores tiny +/-1 tweaks", () => {
    const testDate = "2099-01-12";
    const created = ingestPlanOverrideFeedback({
      briefingDate: testDate,
      diffs: [
        {
          itemId: "kimbap",
          categoryKo: "김밥·삼각김밥",
          categoryEn: "Kimbap & Triangle Kimbap",
          draftQty: 20,
          currentQty: 21,
          deltaQty: 1,
          draftDirectionKo: "평소대로",
          currentDirectionKo: "늘리기",
        },
        {
          itemId: "umbrella",
          categoryKo: "우산·우비",
          categoryEn: "Umbrellas & Raincoats",
          draftQty: 12,
          currentQty: 6,
          deltaQty: -6,
          draftDirectionKo: "늘리기",
          currentDirectionKo: "줄이기",
        },
      ],
    });

    assert.equal(created.length, 1);
    assert.equal(created[0].product_category, "우산·우비");
    assert.equal(created[0].adjustment_hint, "-10%");
    assert.equal(created[0].source_type, "plan_override");
  });
});
