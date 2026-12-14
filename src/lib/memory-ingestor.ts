import { appendStateEvent, upsertContextMemory } from "./db";
import type { ContextMemory, MemoryCategory, PlanDiffEntry } from "./types";

interface CategoryKeyword {
  productCategoryKo: string;
  productCategoryEn: string;
  patterns: RegExp;
}

const CATEGORY_KEYWORDS: CategoryKeyword[] = [
  { productCategoryKo: "김밥·삼각김밥", productCategoryEn: "Kimbap & Triangle Kimbap", patterns: /김밥|삼각김밥|삼김/ },
  { productCategoryKo: "도시락·샌드위치", productCategoryEn: "Bento & Sandwiches", patterns: /도시락|샌드위치|햄버거|버거/ },
  { productCategoryKo: "따뜻한 음료·호빵", productCategoryEn: "Warm Drinks & Steamed Buns", patterns: /호빵|따뜻한|온장|캔커피|핫팩|어묵|군고구마/ },
  { productCategoryKo: "시원한 음료·생수", productCategoryEn: "Cold Drinks & Water", patterns: /생수|물|음료|탄산|커피|아이스/ },
  { productCategoryKo: "우산·우비", productCategoryEn: "Umbrellas & Raincoats", patterns: /우산|우비|장화/ },
  { productCategoryKo: "마스크·휴지", productCategoryEn: "Masks & Tissues", patterns: /마스크|휴지|물티슈|미세먼지/ },
  { productCategoryKo: "간식·과자", productCategoryEn: "Snacks & Confectionery", patterns: /과자|간식|초콜릿|젤리|빵|라면|컵라면/ },
];

export function detectProductCategory(text: string): CategoryKeyword | null {
  for (const kw of CATEGORY_KEYWORDS) {
    if (kw.patterns.test(text)) return kw;
  }
  return null;
}

/**
 * Closed-loop ingestion from end-of-day evaluation (rating + free-text memo).
 */
export function ingestEvaluationFeedback(params: {
  briefingDate: string;
  rating: number;
  memo: string;
}): ContextMemory[] {
  const { briefingDate, rating, memo } = params;
  const trimmed = memo.trim();
  const created: ContextMemory[] = [];

  if (!trimmed) {
    if (rating <= 2) {
      const mem = upsertContextMemory({
        category: "owner_correction",
        product_category: null,
        rule_ko: `${briefingDate} 발주 추천이 아쉬웠던 기록이 있어 보수적으로 수량을 점검해야 합니다.`,
        rule_en: `Low owner satisfaction (${rating}/5) recorded on ${briefingDate}; apply conservative baseline check.`,
        adjustment_hint: "review_cautious",
        source_type: "evaluation",
        source_date: briefingDate,
        confidence: 0.65,
      });
      created.push(mem);
    }
    return created;
  }

  const matchedCat = detectProductCategory(trimmed);

  // Waste / leftover detection
  if (/폐기|남았|남아|안 팔|안팔|과발주|많았/.test(trimmed)) {
    const catKo = matchedCat?.productCategoryKo ?? "신선식품";
    const catEn = matchedCat?.productCategoryEn ?? "Fresh Food";
    const mem = upsertContextMemory({
      category: "waste_pattern",
      product_category: matchedCat?.productCategoryKo ?? null,
      rule_ko: `${catKo} 품목에서 남거나 폐기가 발생한 기록("${trimmed.slice(0, 48)}")이 있어 평소보다 조금 줄여 잡습니다.`,
      rule_en: `Waste/leftover reported for ${catEn} on ${briefingDate}: "${trimmed.slice(0, 60)}". Trim future baseline.`,
      adjustment_hint: "-15%",
      source_type: "evaluation",
      source_date: briefingDate,
      confidence: rating <= 3 ? 0.8 : 0.72,
    });
    created.push(mem);
  }

  // Stockout / sold out early detection
  if (/다 팔|품절|부족|모자|빨리 나가|잘 나갔|잘 팔/.test(trimmed)) {
    const catKo = matchedCat?.productCategoryKo ?? "인기 상품";
    const catEn = matchedCat?.productCategoryEn ?? "Popular Items";
    const mem = upsertContextMemory({
      category: "category_preference",
      product_category: matchedCat?.productCategoryKo ?? null,
      rule_ko: `${catKo} 품목이 빠르게 팔리거나 부족했던 기록("${trimmed.slice(0, 48)}")이 있어 다음 발주 시 넉넉히 챙깁니다.`,
      rule_en: `Fast sell-through / stockout reported for ${catEn} on ${briefingDate}: "${trimmed.slice(0, 60)}". Increase buffer.`,
      adjustment_hint: "+15%",
      source_type: "evaluation",
      source_date: briefingDate,
      confidence: 0.8,
    });
    created.push(mem);
  }

  // Local school / plaza event detection
  if (/학교|초등|중학|학원|운동회|행사|장터|축제|광장|공사/.test(trimmed)) {
    const mem = upsertContextMemory({
      category: "local_event",
      product_category: matchedCat?.productCategoryKo ?? "간식·과자",
      rule_ko: `위례 주변 현장 메모: ${trimmed.slice(0, 64)}`,
      rule_en: `Wirye local event observation from owner (${briefingDate}): "${trimmed.slice(0, 64)}"`,
      adjustment_hint: "+15%",
      source_type: "evaluation",
      source_date: briefingDate,
      confidence: 0.78,
    });
    created.push(mem);
  }

  // General memo fallback if none of the specific patterns triggered
  if (created.length === 0) {
    const category: MemoryCategory = rating >= 4 ? "store_fact" : "owner_correction";
    const mem = upsertContextMemory({
      category,
      product_category: matchedCat?.productCategoryKo ?? null,
      rule_ko: `사장님 하루 기록(${rating}점): ${trimmed.slice(0, 72)}`,
      rule_en: `Owner daily evaluation memo (${rating}/5 on ${briefingDate}): "${trimmed.slice(0, 72)}"`,
      adjustment_hint: rating >= 4 ? "keep_pattern" : "review_cautious",
      source_type: "evaluation",
      source_date: briefingDate,
      confidence: 0.72,
    });
    created.push(mem);
  }

  for (const m of created) {
    appendStateEvent(briefingDate, "memory_ingested", "system", {
      source: "evaluation",
      memoryId: m.id,
      ruleKo: m.rule_ko,
    });
  }

  return created;
}

/**
 * Closed-loop ingestion from interactive Korean copilot chat corrections.
 */
export function ingestChatCorrection(params: {
  briefingDate: string;
  message: string;
}): ContextMemory[] {
  const { briefingDate, message } = params;
  const trimmed = message.trim();
  const created: ContextMemory[] = [];
  const matchedCat = detectProductCategory(trimmed);

  // Waste / leftover report
  if (/폐기|남았|남아|안 팔|재고.*많|창고.*남/.test(trimmed)) {
    const catKo = matchedCat?.productCategoryKo ?? "해당 품목";
    const catEn = matchedCat?.productCategoryEn ?? "Item";
    const mem = upsertContextMemory({
      category: "waste_pattern",
      product_category: matchedCat?.productCategoryKo ?? null,
      rule_ko: `${catKo} 재고 여유 또는 폐기 우려 말씀("${trimmed.slice(0, 48)}")을 기억해 무리하게 늘리지 않습니다.`,
      rule_en: `Owner reported excess stock or waste risk for ${catEn}: "${trimmed.slice(0, 60)}".`,
      adjustment_hint: "-15%",
      source_type: "chat_correction",
      source_date: briefingDate,
      confidence: 0.76,
    });
    created.push(mem);
  }

  // Local school / plaza event report
  if (/운동회|소풍|행사|장터|축제|개학|시험|학원|광장|단체/.test(trimmed)) {
    const catKo = matchedCat?.productCategoryKo ?? "간식·과자";
    const mem = upsertContextMemory({
      category: "local_event",
      product_category: catKo,
      rule_ko: `위례 지웰·주변 학교·도서관 일정 반영: ${trimmed.slice(0, 52)}`,
      rule_en: `Local Hanam Wirye / Gwell school or library event noted in copilot chat (${briefingDate}): "${trimmed.slice(0, 60)}"`,
      adjustment_hint: "+20%",
      source_type: "chat_correction",
      source_date: briefingDate,
      confidence: 0.8,
    });
    created.push(mem);
  }

  // Fast-moving / stockout preference
  if (/다 팔|품절|잘 나|인기|더 팔|부족/.test(trimmed)) {
    const catKo = matchedCat?.productCategoryKo ?? "인기 품목";
    const catEn = matchedCat?.productCategoryEn ?? "Popular item";
    const mem = upsertContextMemory({
      category: "category_preference",
      product_category: matchedCat?.productCategoryKo ?? null,
      rule_ko: `${catKo} 판매가 잘 되는 편("${trimmed.slice(0, 44)}")이라 발주 시 우선 넉넉히 챙깁니다.`,
      rule_en: `Owner noted strong demand for ${catEn}: "${trimmed.slice(0, 56)}".`,
      adjustment_hint: "+15%",
      source_type: "chat_correction",
      source_date: briefingDate,
      confidence: 0.75,
    });
    created.push(mem);
  }

  for (const m of created) {
    appendStateEvent(briefingDate, "memory_ingested", "system", {
      source: "chat_correction",
      memoryId: m.id,
      ruleKo: m.rule_ko,
    });
  }

  return created;
}

/**
 * Closed-loop ingestion when the owner finalizes a plan with significant Draft-vs-Final overrides.
 */
export function ingestPlanOverrideFeedback(params: {
  briefingDate: string;
  diffs: PlanDiffEntry[];
}): ContextMemory[] {
  const { briefingDate, diffs } = params;
  const created: ContextMemory[] = [];

  for (const diff of diffs) {
    if (Math.abs(diff.deltaQty) < 2) continue;
    const increased = diff.deltaQty > 0;
    const mem = upsertContextMemory({
      category: "owner_correction",
      product_category: diff.categoryKo,
      rule_ko: increased
        ? `${diff.categoryKo} 발주를 초안보다 ${diff.deltaQty}개 더 늘려 확정하신 기록이 있습니다.`
        : `${diff.categoryKo} 발주를 초안보다 ${Math.abs(diff.deltaQty)}개 줄여 확정하신 기록이 있습니다.`,
      rule_en: increased
        ? `Owner increased ${diff.categoryEn} by +${diff.deltaQty} vs draft on ${briefingDate}.`
        : `Owner reduced ${diff.categoryEn} by ${diff.deltaQty} vs draft on ${briefingDate}.`,
      adjustment_hint: increased ? "+10%" : "-10%",
      source_type: "plan_override",
      source_date: briefingDate,
      confidence: 0.7,
    });
    created.push(mem);
    appendStateEvent(briefingDate, "memory_ingested", "system", {
      source: "plan_override",
      memoryId: mem.id,
      categoryKo: diff.categoryKo,
      deltaQty: diff.deltaQty,
    });
  }

  return created;
}
