import type { ContextMemory, LocalNewsItem, OrderPlanItem, WeatherBundle } from "../types";

export type ActiveLlmProviderName = "gemini" | "openai" | "deterministic";

export interface LlmRuntimeStatus {
  configured: boolean;
  provider: ActiveLlmProviderName;
  model: string | null;
}

export interface LlmCopilotAdjustment {
  itemId: string;
  newQty: number;
  reasonKo: string;
}

export interface LlmCopilotOutput {
  replyKo: string;
  adjustments: LlmCopilotAdjustment[];
  provider: "gemini" | "openai";
}

export interface LlmSummaryOutput {
  summaryKo: string;
  provider: "gemini" | "openai";
}

export interface LlmPlanAdjustment {
  itemId: string;
  suggestedQty: number;
  reasonKo: string;
}

export interface LlmBriefingResult {
  summaryKo: string;
  planAdjustments: LlmPlanAdjustment[];
  provider: "gemini" | "openai";
}

export interface LlmBriefingOutcome {
  result: LlmBriefingResult | null;
  fallbackReason: string | null;
}

/**
 * Guardrail: Owner-facing Korean copy must contain ZERO English letters.
 */
export function containsEnglishLetters(text: string): boolean {
  return /[A-Za-z]/.test(text);
}

/**
 * Normalize common harmless tokens (like PM2.5, PM10, GS25, °C) into pure Korean
 * so valid LLM responses are not discarded over minor unit/brand tokens.
 */
export function sanitizeKoreanCopy(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, "")
    .replace(/PM\s*2\.5/gi, "초미세먼지")
    .replace(/PM\s*10/gi, "미세먼지")
    .replace(/GS\s*25/gi, "편의점")
    .replace(/°\s*C/gi, "도")
    .replace(/℃/g, "도")
    .replace(/\s+/g, " ")
    .trim();
}

export const DEFAULT_GEMINI_MODEL = "gemini-3.8-flash";
const GEMINI_404_FALLBACK_MODELS = [
  "gemini-3.8-flash",
  "gemini-3.5-flash-lite",
  "gemini-flash-latest",
];

export function getLlmRuntimeStatus(): LlmRuntimeStatus {
  if (process.env.GEMINI_API_KEY) {
    return {
      configured: true,
      provider: "gemini",
      model: process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL,
    };
  }
  if (process.env.OPENAI_API_KEY) {
    return {
      configured: true,
      provider: "openai",
      model: process.env.OPENAI_MODEL || "gpt-4o-mini",
    };
  }
  return {
    configured: false,
    provider: "deterministic",
    model: null,
  };
}

type RawLlmCallResult =
  | { ok: true; text: string; provider: "gemini" | "openai" }
  | { ok: false; reason: string; provider: ActiveLlmProviderName };

async function callSingleGeminiModel(
  apiKey: string,
  model: string,
  systemPrompt: string,
  userPrompt: string
): Promise<RawLlmCallResult & { statusCode?: number }> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20000);
  try {
    const generationConfig: Record<string, unknown> = {
      temperature: 0.35,
      responseMimeType: "application/json",
    };
    if (/^gemini-2\.5/.test(model)) {
      generationConfig.thinkingConfig = { thinkingBudget: 0 };
    }

    const res = await fetch(url, {
      method: "POST",
      signal: controller.signal,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: "user", parts: [{ text: userPrompt }] }],
        generationConfig,
      }),
    });
    clearTimeout(timeout);

    if (!res.ok) {
      let detail = `http_${res.status}`;
      try {
        const errJson = (await res.json()) as { error?: { message?: string } };
        if (errJson.error?.message) {
          detail = `http_${res.status}: ${errJson.error.message.slice(0, 140)}`;
        }
      } catch {
        // ignore body parse failure
      }
      console.warn(`[convini-mate/llm] Gemini error (${model}): ${detail}`);
      return { ok: false, reason: detail, provider: "gemini", statusCode: res.status };
    }

    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text ?? null;
    if (!text) {
      console.warn(`[convini-mate/llm] Gemini (${model}) returned empty candidate text`);
      return { ok: false, reason: "empty_response", provider: "gemini" };
    }
    return { ok: true, text, provider: "gemini" };
  } catch (err) {
    clearTimeout(timeout);
    const reason =
      err instanceof Error && err.name === "AbortError"
        ? "timeout_20s"
        : err instanceof Error
        ? `fetch_error: ${err.message.slice(0, 100)}`
        : "unknown_fetch_error";
    console.warn(`[convini-mate/llm] Gemini (${model}) call failed: ${reason}`);
    return { ok: false, reason, provider: "gemini" };
  }
}

async function callGeminiJson(
  systemPrompt: string,
  userPrompt: string
): Promise<RawLlmCallResult> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return { ok: false, reason: "no_api_key", provider: "deterministic" };

  const primary = process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL;
  const candidates = Array.from(new Set([primary, ...GEMINI_404_FALLBACK_MODELS]));

  let lastResult: RawLlmCallResult = { ok: false, reason: "no_model_tried", provider: "gemini" };
  for (const model of candidates) {
    const res = await callSingleGeminiModel(apiKey, model, systemPrompt, userPrompt);
    if (res.ok) return res;
    lastResult = res;
    // Only fall through to next model alias if the model ID itself returned 404
    if (res.statusCode !== 404) {
      break;
    }
  }
  return lastResult;
}

async function callOpenAiJson(
  systemPrompt: string,
  userPrompt: string
): Promise<RawLlmCallResult> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return { ok: false, reason: "no_api_key", provider: "deterministic" };

  const model = process.env.OPENAI_MODEL || "gpt-4o-mini";
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20000);
  try {
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.35,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
      }),
    });
    clearTimeout(timeout);

    if (!res.ok) {
      const detail = `http_${res.status}`;
      console.warn(`[convini-mate/llm] OpenAI error (${model}): ${detail}`);
      return { ok: false, reason: detail, provider: "openai" };
    }

    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const text = data.choices?.[0]?.message?.content ?? null;
    if (!text) {
      return { ok: false, reason: "empty_response", provider: "openai" };
    }
    return { ok: true, text, provider: "openai" };
  } catch (err) {
    clearTimeout(timeout);
    const reason =
      err instanceof Error && err.name === "AbortError"
        ? "timeout_20s"
        : err instanceof Error
        ? `fetch_error: ${err.message.slice(0, 100)}`
        : "unknown_fetch_error";
    console.warn(`[convini-mate/llm] OpenAI call failed: ${reason}`);
    return { ok: false, reason, provider: "openai" };
  }
}

async function callActiveLlmJson(
  systemPrompt: string,
  userPrompt: string
): Promise<RawLlmCallResult> {
  const status = getLlmRuntimeStatus();
  if (!status.configured) {
    return { ok: false, reason: "no_api_key", provider: "deterministic" };
  }

  if (status.provider === "gemini") {
    return callGeminiJson(systemPrompt, userPrompt);
  }
  if (status.provider === "openai") {
    return callOpenAiJson(systemPrompt, userPrompt);
  }
  return { ok: false, reason: "no_api_key", provider: "deterministic" };
}

/**
 * Generate BOTH the pure-Korean morning briefing summary AND per-category
 * ordering recommendations (suggestedQty + reasonKo) using the active LLM.
 */
export async function generateBriefingPlanAndSummaryWithLlm(input: {
  briefingDate: string;
  weather: WeatherBundle;
  news: LocalNewsItem[];
  baselinePlan: OrderPlanItem[];
  memories: ContextMemory[];
}): Promise<LlmBriefingOutcome> {
  const status = getLlmRuntimeStatus();
  if (!status.configured) {
    return { result: null, fallbackReason: null };
  }

  const systemPrompt = [
    "당신은 경기도 성남시 수정구 위례중앙광장 편의점 사장님의 아침 발주를 돕는 친절하고 실전적인 도우미입니다.",
    "호칭이 필요할 때는 '사장님'으로만 부르거나 호칭 없이 자연스럽게 작성하고, 가족 호칭은 사용하지 마세요.",
    "중요 규칙: 모든 한국어 문장(summaryKo, reasonKo)에는 영어 알파벳(A-Z, a-z)을 단 한 글자도 쓰지 마세요. 순수한 한국어 존댓말만 사용하세요.",
    "오늘·내일·모레 날씨, 미세먼지, 최근 동네 소식(있을 때만 언급), 그리고 사장님의 지난 매장 기억을 종합해 각 품목의 합리적인 발주 수량(suggestedQty)과 짧은 이유(reasonKo)를 제안하세요.",
    "summaryKo는 3~4문장으로 따뜻하고 명확하게 작성하세요.",
    "planAdjustments 배열에는 baselinePlan의 각 id에 대해 suggestedQty(0~200 정수)와 reasonKo(1문장)를 포함하세요.",
    '반드시 다음 JSON 형식으로만 응답하세요: {"summaryKo":"...","planAdjustments":[{"itemId":"...","suggestedQty":20,"reasonKo":"..."}]}',
  ].join("\n");

  const userPrompt = JSON.stringify({
    briefingDate: input.briefingDate,
    weatherDays: input.weather.days,
    airQualityKo: input.weather.airQuality.gradeKo,
    recentLocalNews: input.news.slice(0, 4).map((n) => ({
      tagKo: n.impactTagKo,
      title: n.title,
      publishedAt: n.publishedAt,
    })),
    baselinePlan: input.baselinePlan.map((p) => ({
      id: p.id,
      categoryKo: p.categoryKo,
      baseQty: p.baseQty,
      ruleSuggestedQty: p.suggestedQty,
    })),
    storeMemoriesKo: input.memories.slice(0, 8).map((m) => ({
      category: m.category,
      productCategory: m.product_category,
      ruleKo: m.rule_ko,
      hint: m.adjustment_hint,
    })),
  });

  const raw = await callActiveLlmJson(systemPrompt, userPrompt);
  if (!raw.ok) {
    return { result: null, fallbackReason: raw.reason };
  }

  try {
    const parsed = JSON.parse(raw.text) as {
      summaryKo?: string;
      planAdjustments?: Array<{
        itemId?: string;
        suggestedQty?: number;
        reasonKo?: string;
      }>;
    };

    const summaryKo = parsed.summaryKo ? sanitizeKoreanCopy(parsed.summaryKo) : "";
    if (!summaryKo || summaryKo.length < 15) {
      return { result: null, fallbackReason: "summary_too_short" };
    }
    if (containsEnglishLetters(summaryKo)) {
      console.warn(`[convini-mate/llm] Rejected summaryKo with English text: ${summaryKo}`);
      return { result: null, fallbackReason: "english_letters_in_summary" };
    }

    const validIds = new Set(input.baselinePlan.map((p) => p.id));
    const planAdjustments: LlmPlanAdjustment[] = [];

    for (const adj of parsed.planAdjustments ?? []) {
      if (!adj.itemId || !validIds.has(adj.itemId)) continue;
      if (typeof adj.suggestedQty !== "number" || !Number.isFinite(adj.suggestedQty)) continue;
      const clampedQty = Math.max(0, Math.min(200, Math.round(adj.suggestedQty)));
      const cleanedReason = adj.reasonKo ? sanitizeKoreanCopy(adj.reasonKo) : "";
      const safeReason =
        cleanedReason && !containsEnglishLetters(cleanedReason)
          ? cleanedReason
          : "오늘 날씨와 지난 매장 기록을 반영해 추천 수량을 잡았습니다.";
      planAdjustments.push({
        itemId: adj.itemId,
        suggestedQty: clampedQty,
        reasonKo: safeReason,
      });
    }

    return {
      result: {
        summaryKo,
        planAdjustments,
        provider: raw.provider,
      },
      fallbackReason: null,
    };
  } catch {
    console.warn("[convini-mate/llm] Failed to parse briefing JSON from LLM");
    return { result: null, fallbackReason: "json_parse_error" };
  }
}

/**
 * Backwards-compatible summary-only helper used by existing callers/tests.
 */
export async function enhanceBriefingSummaryKo(input: {
  weather: WeatherBundle;
  news: LocalNewsItem[];
  plan: OrderPlanItem[];
  memories: ContextMemory[];
}): Promise<LlmSummaryOutput | null> {
  const outcome = await generateBriefingPlanAndSummaryWithLlm({
    briefingDate: input.weather.days[0]?.date ?? "",
    weather: input.weather,
    news: input.news,
    baselinePlan: input.plan,
    memories: input.memories,
  });
  if (!outcome.result) return null;
  return {
    summaryKo: outcome.result.summaryKo,
    provider: outcome.result.provider,
  };
}

/**
 * Optionally process an interactive Korean copilot turn using the configured LLM.
 * Validates all itemIds, quantity bounds, and strict pure-Korean reply before returning.
 */
export async function planCopilotTurnWithLlm(input: {
  ownerMessage: string;
  currentPlan: OrderPlanItem[];
  weather: WeatherBundle;
  memories: ContextMemory[];
}): Promise<LlmCopilotOutput | null> {
  const status = getLlmRuntimeStatus();
  if (!status.configured) return null;

  const systemPrompt = [
    "당신은 위례중앙광장 편의점 사장님의 아침 발주 수량 조정을 돕는 친절한 한국어 도우미입니다.",
    "replyKo와 reasonKo에는 영어 알파벳(A-Z, a-z)이나 어려운 전문 용어를 절대 쓰지 말고, 정중하고 쉬운 순수 한국어(존댓말)로만 답하세요.",
    "사장님의 말씀(폐기, 재고 여유, 품절, 학교/광장 행사, 직접 수량 변경)에 따라 조정이 필요한 품목만 adjustments 배열에 넣으세요.",
    "itemId는 반드시 제공된 currentPlan의 id 중 하나여야 하며, newQty는 0~200 사이 정수여야 합니다.",
    '반드시 JSON 형식 {"replyKo": "...", "adjustments": [{"itemId": "...", "newQty": 10, "reasonKo": "..."}]} 으로만 응답하세요.',
  ].join("\n");

  const userPrompt = JSON.stringify({
    ownerMessage: input.ownerMessage,
    todayWeather: input.weather.days[0],
    airQuality: input.weather.airQuality.gradeKo,
    currentPlan: input.currentPlan.map((p) => ({
      id: p.id,
      categoryKo: p.categoryKo,
      baseQty: p.baseQty,
      suggestedQty: p.suggestedQty,
    })),
    storeMemories: input.memories.slice(0, 6).map((m) => m.rule_ko),
  });

  const raw = await callActiveLlmJson(systemPrompt, userPrompt);
  if (!raw.ok) return null;

  try {
    const parsed = JSON.parse(raw.text) as {
      replyKo?: string;
      adjustments?: Array<{ itemId?: string; newQty?: number; reasonKo?: string }>;
    };

    const replyKo = parsed.replyKo ? sanitizeKoreanCopy(parsed.replyKo) : "";
    if (!replyKo || containsEnglishLetters(replyKo)) {
      return null;
    }

    const validIds = new Set(input.currentPlan.map((p) => p.id));
    const adjustments: LlmCopilotAdjustment[] = [];

    for (const adj of parsed.adjustments ?? []) {
      if (!adj.itemId || !validIds.has(adj.itemId)) continue;
      if (typeof adj.newQty !== "number" || !Number.isFinite(adj.newQty)) continue;
      const clampedQty = Math.max(0, Math.min(200, Math.round(adj.newQty)));
      const cleanedReason = adj.reasonKo ? sanitizeKoreanCopy(adj.reasonKo) : "";
      const safeReason =
        cleanedReason && !containsEnglishLetters(cleanedReason)
          ? cleanedReason
          : "사장님 말씀을 반영해 수량을 조정했습니다.";
      adjustments.push({
        itemId: adj.itemId,
        newQty: clampedQty,
        reasonKo: safeReason,
      });
    }

    return {
      replyKo,
      adjustments,
      provider: raw.provider,
    };
  } catch {
    return null;
  }
}
