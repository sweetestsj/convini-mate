import type {
  ContextMemory,
  LocalEventItem,
  LocalNewsItem,
  OrderPlanItem,
  TrendingItem,
  WeatherBundle,
} from "../types";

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
  recommendationsKo: string[];
  tomorrowNotesKo: string[];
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

const SINO_KOREAN_DIGITS: Record<string, number> = {
  영: 0,
  공: 0,
  일: 1,
  이: 2,
  삼: 3,
  사: 4,
  오: 5,
  육: 6,
  칠: 7,
  팔: 8,
  구: 9,
};

function parseSinoKoreanTempNumber(word: string): number | null {
  const clean = word.replace(/\s+/g, "");
  if (clean in SINO_KOREAN_DIGITS) {
    return SINO_KOREAN_DIGITS[clean];
  }
  const match = clean.match(/^(이|삼|사)?십([일이삼사오육칠팔구])?$/);
  if (!match) return null;
  const tens = match[1] ? SINO_KOREAN_DIGITS[match[1]] : 1;
  const ones = match[2] ? SINO_KOREAN_DIGITS[match[2]] : 0;
  return tens * 10 + ones;
}

/**
 * Convert awkward spelled-out Korean temperatures (e.g., "영하 칠 도", "영상 사 도",
 * "영하 십이 도") into natural Arabic numerals ("영하 7도", "영상 4도", "영하 12도").
 */
export function normalizeSpelledOutKoreanTemperatures(text: string): string {
  return text.replace(
    /(영하|영상|최저|최고)\s+((?:[이삼사]?십\s*[일이삼사오육칠팔구]?)|[영공일이삼사오육칠팔구])\s*도/g,
    (full, prefix: string, numWord: string) => {
      const parsed = parseSinoKoreanTempNumber(numWord);
      if (parsed === null) return full;
      return `${prefix} ${parsed}도`;
    }
  );
}

/**
 * Normalize common harmless tokens (like PM2.5, PM10, GS25, SNS, °C) into pure Korean
 * so valid LLM responses are not discarded over minor unit/brand tokens.
 */
export function sanitizeKoreanCopy(text: string): string {
  const normalized = text
    .replace(/```[\s\S]*?```/g, "")
    .replace(/PM\s*2\.5/gi, "초미세먼지")
    .replace(/PM\s*10/gi, "미세먼지")
    .replace(/GS\s*25/gi, "편의점")
    .replace(/\bSNS\b/gi, "온라인")
    .replace(/°\s*C/gi, "도")
    .replace(/℃/g, "도")
    .replace(/\s+/g, " ")
    .trim();
  return normalizeSpelledOutKoreanTemperatures(normalized);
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
 * Generate the pure-Korean morning briefing summary, free-text ordering
 * recommendations (recommendationsKo), and optional structured plan deltas.
 */
export async function generateBriefingPlanAndSummaryWithLlm(input: {
  briefingDate: string;
  weather: WeatherBundle;
  news: LocalNewsItem[];
  trends?: TrendingItem[];
  localEvents?: LocalEventItem[];
  baselinePlan: OrderPlanItem[];
  memories: ContextMemory[];
}): Promise<LlmBriefingOutcome> {
  const status = getLlmRuntimeStatus();
  if (!status.configured) {
    return { result: null, fallbackReason: null };
  }

  const systemPrompt = [
    "당신은 경기도 하남시 학암동 위례대로 220-1(위례 지웰푸르지오 단지 내 상가) 위례지웰 편의점 사장님의 아침 발주를 돕는 친절하고 실전적인 도우미입니다.",
    "상권 특성: 784세대 중대형 주거형 오피스텔 대단지, 도보 2~3분 거리 스타필드시티 위례·하남시 위례도서관(매주 목요일 휴관), 인근 위례중·위례고·위례초 통학권, 휴먼링·장지천 공원 산책객과 가족 단위 야식·간편식 수요가 핵심입니다.",
    "호칭이 필요할 때는 '사장님'으로만 부르거나 호칭 없이 자연스럽게 작성하고, 가족 호칭은 사용하지 마세요.",
    "중요 규칙: 모든 한국어 문장(summaryKo, recommendationsKo, tomorrowNotesKo, reasonKo)에는 영어 알파벳(A-Z, a-z)을 단 한 글자도 쓰지 마세요. 순수한 한국어 존댓말만 사용하세요.",
    "숫자 표기 규칙: 기온·확률·날짜·시각 등 숫자는 반드시 아라비아 숫자로 쓰세요 (예: '영하 7도', '영상 4도', '강수 확률 60%', '오전 10시'). '영하 칠 도', '영상 사 도'처럼 한글 숫자로 풀어 쓰지 마세요.",
    "임의의 정확한 재고 개수(예: '24개', '14개')를 지어내지 말고, 날씨(오늘·내일·모레), 미세먼지, 이번 주 주변 일정(upcomingLocalEvents: 학교 학사일정·도서관 휴관/프로그램·스타필드·공원·동네행사), 하남 위례 동네 소식, 요즘 뜨는 캐릭터·온라인 화제 상품·신상(recentTrends), 그리고 지난 매장 기억을 종합해 실질적인 발주 방향을 제안하세요.",
    "upcomingLocalEvents 중 우선순위 1순위(인근 학교 시험·방학·행사, 위례도서관 목요일 휴관, 스타필드 행사)가 있으면 summaryKo나 recommendationsKo, tomorrowNotesKo에 구체적인 발주 영향으로 꼭 연결해 주세요.",
    "summaryKo는 3~4문장으로 따뜻하고 명확하게 작성하세요.",
    "recommendationsKo는 오늘 발주 시 바로 참고할 수 있는 핵심 추천 4~5개 문장 배열로 작성하세요 (예: 날씨/폐기 대비, 주변 학교·도서관·스타필드·공원 일정 반영, 유행 캐릭터·신상·간식 포인트 포함).",
    "tomorrowNotesKo는 오늘 넣는 발주가 내일 매대에 들어오는 점을 고려해, 내일 날씨·기온 변화·내일 예정된 학교·도서관·스타필드·주변 일정에 맞춰 미리 대비할 '내일 발주 참고사항' 2~3개 문장 배열로 작성하세요.",
    '반드시 다음 JSON 형식으로만 응답하세요: {"summaryKo":"...","recommendationsKo":["...","..."],"tomorrowNotesKo":["...","..."],"planAdjustments":[{"itemId":"...","suggestedQty":20,"reasonKo":"..."}]}',
  ].join("\n");

  const tomorrowWeather = input.weather.days[1] ?? null;
  const tomorrowDate = tomorrowWeather?.date ?? null;
  const tomorrowEvents = tomorrowDate
    ? (input.localEvents ?? []).filter((ev) => ev.event_date === tomorrowDate)
    : [];

  const userPrompt = JSON.stringify({
    briefingDate: input.briefingDate,
    weatherDays: input.weather.days,
    tomorrowWeather,
    tomorrowEvents: tomorrowEvents.map((ev) => ({
      priority: ev.priority,
      categoryKo: ev.category_ko,
      placeKo: ev.place_ko,
      titleKo: ev.title_ko,
      summaryKo: ev.summary_ko,
    })),
    airQualityKo: input.weather.airQuality.gradeKo,
    upcomingLocalEvents: (input.localEvents ?? []).slice(0, 8).map((ev) => ({
      date: ev.event_date,
      priority: ev.priority,
      categoryKo: ev.category_ko,
      placeKo: ev.place_ko,
      titleKo: ev.title_ko,
      summaryKo: ev.summary_ko,
    })),
    recentLocalNews: input.news.slice(0, 4).map((n) => ({
      tagKo: n.impactTagKo,
      title: n.title,
      publishedAt: n.publishedAt,
    })),
    recentTrends: (input.trends ?? []).slice(0, 6).map((t) => ({
      tagKo: t.tagKo,
      titleKo: t.titleKo,
      summaryKo: t.summaryKo,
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
      recommendationsKo?: string[];
      tomorrowNotesKo?: string[];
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

    const recommendationsKo: string[] = [];
    for (const rec of parsed.recommendationsKo ?? []) {
      if (typeof rec !== "string") continue;
      const cleaned = sanitizeKoreanCopy(rec);
      if (cleaned.length >= 8 && !containsEnglishLetters(cleaned)) {
        recommendationsKo.push(cleaned);
      }
    }

    const tomorrowNotesKo: string[] = [];
    for (const note of parsed.tomorrowNotesKo ?? []) {
      if (typeof note !== "string") continue;
      const cleaned = sanitizeKoreanCopy(note);
      if (cleaned.length >= 8 && !containsEnglishLetters(cleaned)) {
        tomorrowNotesKo.push(cleaned);
      }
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
          : "오늘 날씨와 지난 매장 기록을 반영해 추천 방향을 잡았습니다.";
      planAdjustments.push({
        itemId: adj.itemId,
        suggestedQty: clampedQty,
        reasonKo: safeReason,
      });
    }

    return {
      result: {
        summaryKo,
        recommendationsKo: recommendationsKo.slice(0, 6),
        tomorrowNotesKo: tomorrowNotesKo.slice(0, 4),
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
  trends?: TrendingItem[];
  localEvents?: LocalEventItem[];
  memories: ContextMemory[];
}): Promise<LlmCopilotOutput | null> {
  const status = getLlmRuntimeStatus();
  if (!status.configured) return null;

  const systemPrompt = [
    "당신은 경기도 하남시 학암동 위례 지웰푸르지오(위례대로 220-1) 위례지웰 편의점 사장님의 아침 발주 상담을 돕는 친절한 한국어 도우미입니다.",
    "상권 특성: 784세대 주거형 오피스텔 대단지, 도보 2~3분 스타필드시티 위례·하남시 위례도서관(매주 목요일 휴관), 인근 위례중·위례고·위례초 통학권, 휴먼링 산책객과 가족 야식·간편식 수요가 특징입니다.",
    "호칭은 '사장님'만 사용하거나 호칭 없이 자연스럽게 답하고, 가족 호칭은 쓰지 마세요.",
    "replyKo와 reasonKo에는 영어 알파벳(A-Z, a-z)이나 어려운 전문 용어를 절대 쓰지 말고, 정중하고 쉬운 순수 한국어(존댓말)로만 답하세요.",
    "오늘 날씨, 미세먼지, 이번 주 주변 일정(upcomingLocalEvents: 학교·도서관·스타필드·공원·동네행사), 최근 유행 간식·신상(recentTrends), 지난 매장 기억을 참고해 실전적인 발주 조언을 해 주세요.",
    "숫자 표기 규칙: 기온·확률·수량·시각 등은 반드시 아라비아 숫자로 쓰세요 (예: '영하 7도', '영상 4도', '3개'). '영하 칠 도', '영상 사 도'처럼 한글 숫자로 풀어 쓰지 마세요.",
    "사장님이 특정 품목 수량을 직접 바꾸고 싶어 할 때만 adjustments 배열에 넣고, 일반 상담/질문이면 adjustments는 빈 배열 []로 두세요.",
    '반드시 JSON 형식 {"replyKo": "...", "adjustments": [{"itemId": "...", "newQty": 10, "reasonKo": "..."}]} 으로만 응답하세요.',
  ].join("\n");

  const userPrompt = JSON.stringify({
    ownerMessage: input.ownerMessage,
    todayWeather: input.weather.days[0],
    airQuality: input.weather.airQuality.gradeKo,
    upcomingLocalEvents: (input.localEvents ?? []).slice(0, 8).map((ev) => ({
      date: ev.event_date,
      priority: ev.priority,
      categoryKo: ev.category_ko,
      placeKo: ev.place_ko,
      titleKo: ev.title_ko,
      summaryKo: ev.summary_ko,
    })),
    recentTrends: (input.trends ?? []).slice(0, 5).map((t) => ({
      tagKo: t.tagKo,
      titleKo: t.titleKo,
      summaryKo: t.summaryKo,
    })),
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
