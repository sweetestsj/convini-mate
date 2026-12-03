import type { OrderPlanItem, PlanDiffEntry, PlanDiffSummary } from "./types";

export function computeDirectionKo(baseQty: number, suggestedQty: number): "늘리기" | "평소대로" | "줄이기" {
  if (suggestedQty > baseQty) return "늘리기";
  if (suggestedQty < baseQty) return "줄이기";
  return "평소대로";
}

export function computeDeltaPercent(baseQty: number, suggestedQty: number): number {
  if (baseQty <= 0) return suggestedQty > 0 ? 100 : 0;
  return Math.round(((suggestedQty - baseQty) / baseQty) * 100);
}

export function computePlanDiff(
  draftPlan: OrderPlanItem[],
  currentPlan: OrderPlanItem[]
): PlanDiffSummary {
  const draftMap = new Map(draftPlan.map((item) => [item.id, item]));
  const entries: PlanDiffEntry[] = [];

  for (const curr of currentPlan) {
    const draft = draftMap.get(curr.id);
    if (!draft) {
      entries.push({
        itemId: curr.id,
        categoryKo: curr.categoryKo,
        categoryEn: curr.categoryEn,
        draftQty: 0,
        currentQty: curr.suggestedQty,
        deltaQty: curr.suggestedQty,
        draftDirectionKo: "없음",
        currentDirectionKo: curr.directionKo,
      });
      continue;
    }

    if (draft.suggestedQty !== curr.suggestedQty) {
      entries.push({
        itemId: curr.id,
        categoryKo: curr.categoryKo,
        categoryEn: curr.categoryEn,
        draftQty: draft.suggestedQty,
        currentQty: curr.suggestedQty,
        deltaQty: curr.suggestedQty - draft.suggestedQty,
        draftDirectionKo: draft.directionKo,
        currentDirectionKo: curr.directionKo,
      });
    }
  }

  const totalItems = Math.max(draftPlan.length, currentPlan.length, 1);
  return {
    changedCount: entries.length,
    totalItems,
    overrideRate: Number((entries.length / totalItems).toFixed(3)),
    entries,
  };
}
