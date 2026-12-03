import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  computeDeltaPercent,
  computeDirectionKo,
  computePlanDiff,
} from "../src/lib/plan-diff";
import type { OrderPlanItem } from "../src/lib/types";

function makeItem(overrides: Partial<OrderPlanItem>): OrderPlanItem {
  return {
    id: "kimbap",
    categoryKo: "김밥·삼각김밥",
    categoryEn: "Kimbap & Triangle Kimbap",
    unitKo: "개",
    baseQty: 20,
    suggestedQty: 20,
    directionKo: "평소대로",
    deltaPercent: 0,
    reasonKo: "평소 수량을 유지합니다.",
    appliedMemoryIds: [],
    ...overrides,
  };
}

describe("plan-diff", () => {
  it("computes Korean direction labels accurately", () => {
    assert.equal(computeDirectionKo(10, 14), "늘리기");
    assert.equal(computeDirectionKo(10, 7), "줄이기");
    assert.equal(computeDirectionKo(10, 10), "평소대로");
  });

  it("computes rounded delta percentages and handles zero base quantity", () => {
    assert.equal(computeDeltaPercent(20, 25), 25);
    assert.equal(computeDeltaPercent(20, 17), -15);
    assert.equal(computeDeltaPercent(20, 20), 0);
    assert.equal(computeDeltaPercent(0, 5), 100);
    assert.equal(computeDeltaPercent(0, 0), 0);
  });

  it("returns zero changes when draft and current plans match", () => {
    const plan = [
      makeItem({ id: "kimbap", suggestedQty: 22, directionKo: "늘리기" }),
      makeItem({ id: "umbrella", categoryKo: "우산·우비", categoryEn: "Umbrellas", suggestedQty: 4 }),
    ];
    const diff = computePlanDiff(plan, plan);
    assert.equal(diff.changedCount, 0);
    assert.equal(diff.totalItems, 2);
    assert.equal(diff.overrideRate, 0);
    assert.deepEqual(diff.entries, []);
  });

  it("tracks quantity edits and newly added items in plan diff", () => {
    const draft = [
      makeItem({ id: "kimbap", suggestedQty: 24, directionKo: "늘리기" }),
      makeItem({ id: "umbrella", categoryKo: "우산·우비", categoryEn: "Umbrellas", suggestedQty: 12, directionKo: "늘리기" }),
    ];
    const current = [
      makeItem({ id: "kimbap", suggestedQty: 24, directionKo: "늘리기" }),
      makeItem({ id: "umbrella", categoryKo: "우산·우비", categoryEn: "Umbrellas", suggestedQty: 4, directionKo: "평소대로" }),
      makeItem({ id: "warm_drink", categoryKo: "따뜻한 음료·호빵", categoryEn: "Warm Drinks", suggestedQty: 15, directionKo: "늘리기" }),
    ];

    const diff = computePlanDiff(draft, current);
    assert.equal(diff.changedCount, 2);
    assert.equal(diff.totalItems, 3);
    assert.equal(diff.overrideRate, 0.667);

    const umbrellaEntry = diff.entries.find((e) => e.itemId === "umbrella");
    assert.ok(umbrellaEntry);
    assert.equal(umbrellaEntry.draftQty, 12);
    assert.equal(umbrellaEntry.currentQty, 4);
    assert.equal(umbrellaEntry.deltaQty, -8);

    const addedEntry = diff.entries.find((e) => e.itemId === "warm_drink");
    assert.ok(addedEntry);
    assert.equal(addedEntry.draftQty, 0);
    assert.equal(addedEntry.currentQty, 15);
    assert.equal(addedEntry.draftDirectionKo, "없음");
  });
});
