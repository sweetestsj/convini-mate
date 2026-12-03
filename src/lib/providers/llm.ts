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

/**
 * Guardrail: Owner-facing Korean copy must contain ZERO English letters.
 */
export function containsEnglishLetters(text: string): boolean {
  return /[A-Za-z]/.test(text);
}

export function getLlmRuntimeStatus(): LlmRuntimeStatus {
  if (process.env.GEMINI_API_KEY) {
    return {
      configured: true,
      provider: "gemini",
      model: process.env.GEMINI_MODEL || "gemini-2.5-flash",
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

async function callGeminiJson(systemPrompt: string, userPrompt: string): Promise<string | null> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;

  const model = process.env.GEMINI_MODEL || "gemini-2.5-flash";
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(url, {
      method: "POST",
      signal: controller.signal,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: "user", parts: [{ text: userPrompt }] }],
        generationConfig: {
          temperature: 0.3,
          responseMimeType: "application/json",
        },
      }),
    });
    clearTimeout(timeout);
    if (!res.ok) return null;

    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    return data.candidates?.[0]?.content?.parts?.[0]?.text ?? null;
  } catch {
    clearTimeout(timeout);
    return null;
  }
}

async function callOpenAiJson(systemPrompt: string, userPrompt: string): Promise<string | null> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return null;

  const model = process.env.OPENAI_MODEL || "gpt-4o-mini";
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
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
        temperature: 0.3,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
      }),
    });
    clearTimeout(timeout);
    if (!res.ok) return null;

    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    return data.choices?.[0]?.message?.content ?? null;
  } catch {
    clearTimeout(timeout);
    return null;
  }
}

async function callActiveLlmJson(
  systemPrompt: string,
  userPrompt: string
): Promise<{ text: string; provider: "gemini" | "openai" } | null> {
  const status = getLlmRuntimeStatus();
  if (!status.configured) return null;

  if (status.provider === "gemini") {
    const text = await callGeminiJson(systemPrompt, userPrompt);
    return text ? { text, provider: "gemini" } : null;
  }
  if (status.provider === "openai") {
    const text = await callOpenAiJson(systemPrompt, userPrompt);
    return text ? { text, provider: "openai" } : null;
  }
  return null;
}

/**
 * Optionally enhance the morning Korean summary using the configured LLM.
 * Enforces strict pure-Korean output and falls back to null on any error.
 */
export async function enhanceBriefingSummaryKo(input: {
  weather: WeatherBundle;
  news: LocalNewsItem[];
  plan: OrderPlanItem[];
  memories: ContextMemory[];
}): Promise<LlmSummaryOutput | null> {
  const systemPrompt = [
    "당신은 경기도 성남시 위례중앙광장 편의점 사장님을 돕는 아침 발주 안내 도우미입니다.",
    "반드시 순수한 한국어(존댓말)만 사용하고, 영어 알파벳이나 전문 용어를 단 한 글자도 쓰지 마세요.",
    "3~4문장으로 간결하고 따뜻하게 오늘 날씨, 미세먼지, 동네 소식, 지난 매장 기억, 핵심 발주 방향을 정리하세요.",
    '반드시 JSON 형식 {"summaryKo": "..."} 으로만 응답하세요.',
  ].join("\n");

  const userPrompt = JSON.stringify({
    weatherDays: input.weather.days,
    airQuality: input.weather.airQuality.gradeKo,
    localNews: input.news.slice(0, 3).map((n) => ({ tag: n.impactTagKo, title: n.title })),
    planHighlights: input.plan.map((p) => ({
      categoryKo: p.categoryKo,
      baseQty: p.baseQty,
      suggestedQty: p.suggestedQty,
      directionKo: p.directionKo,
    })),
    storeMemories: input.memories.slice(0, 6).map((m) => m.rule_ko),
  });

  const raw = await callActiveLlmJson(systemPrompt, userPrompt);
  if (!raw) return null;

  try {
    const parsed = JSON.parse(raw.text) as { summaryKo?: string };
    const summaryKo = parsed.summaryKo?.trim();
    if (!summaryKo || summaryKo.length < 20 || containsEnglishLetters(summaryKo)) {
      return null;
    }
    return { summaryKo, provider: raw.provider };
  } catch {
    return null;
  }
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
  const systemPrompt = [
    "당신은 위례중앙광장 편의점 사장님의 아침 발주 수량 조정을 돕는 친절한 한국어 도우미입니다.",
    "replyKo에는 영어 알파벳이나 어려운 전문 용어를 절대 쓰지 말고, 정중하고 쉬운 순수 한국어(존댓말)로만 답하세요.",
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
  if (!raw) return null;

  try {
    const parsed = JSON.parse(raw.text) as {
      replyKo?: string;
      adjustments?: Array<{ itemId?: string; newQty?: number; reasonKo?: string }>;
    };

    const replyKo = parsed.replyKo?.trim();
    if (!replyKo || containsEnglishLetters(replyKo)) {
      return null;
    }

    const validIds = new Set(input.currentPlan.map((p) => p.id));
    const adjustments: LlmCopilotAdjustment[] = [];

    for (const adj of parsed.adjustments ?? []) {
      if (!adj.itemId || !validIds.has(adj.itemId)) continue;
      if (typeof adj.newQty !== "number" || !Number.isFinite(adj.newQty)) continue;
      const clampedQty = Math.max(0, Math.min(200, Math.round(adj.newQty)));
      const cleanReason =
        adj.reasonKo && !containsEnglishLetters(adj.reasonKo)
          ? adj.reasonKo.trim()
          : "사장님 말씀을 반영해 수량을 조정했습니다.";
      adjustments.push({
        itemId: adj.itemId,
        newQty: clampedQty,
        reasonKo: cleanReason,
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
