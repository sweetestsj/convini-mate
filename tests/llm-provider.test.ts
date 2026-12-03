import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import {
  containsEnglishLetters,
  enhanceBriefingSummaryKo,
  getLlmRuntimeStatus,
  planCopilotTurnWithLlm,
} from "../src/lib/providers/llm";

const savedEnv = {
  GEMINI_API_KEY: process.env.GEMINI_API_KEY,
  GEMINI_MODEL: process.env.GEMINI_MODEL,
  OPENAI_API_KEY: process.env.OPENAI_API_KEY,
  OPENAI_MODEL: process.env.OPENAI_MODEL,
};

function restoreEnv() {
  for (const [key, val] of Object.entries(savedEnv)) {
    if (val === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = val;
    }
  }
}

describe("providers/llm", () => {
  afterEach(() => {
    restoreEnv();
  });

  it("enforces strict zero-English-letter guardrail on Korean copy", () => {
    assert.equal(containsEnglishLetters("오늘 위례중앙광장은 맑고 기온은 4도에서 11도입니다."), false);
    assert.equal(containsEnglishLetters("김밥·삼각김밥 24개 (+20%), 오전 10시 마감!"), false);
    assert.equal(containsEnglishLetters("오늘 AI 추천 수량입니다."), true);
    assert.equal(containsEnglishLetters("Open-Meteo 날씨 기준"), true);
    assert.equal(containsEnglishLetters("SKU 재고 확인"), true);
  });

  it("reports deterministic mode when no LLM API keys are configured", () => {
    delete process.env.GEMINI_API_KEY;
    delete process.env.OPENAI_API_KEY;

    const status = getLlmRuntimeStatus();
    assert.deepEqual(status, {
      configured: false,
      provider: "deterministic",
      model: null,
    });
  });

  it("selects Gemini over OpenAI when both keys are set, and OpenAI when only OpenAI is set", () => {
    process.env.GEMINI_API_KEY = "test-gemini-key";
    process.env.GEMINI_MODEL = "gemini-2.5-flash";
    process.env.OPENAI_API_KEY = "test-openai-key";

    assert.deepEqual(getLlmRuntimeStatus(), {
      configured: true,
      provider: "gemini",
      model: "gemini-2.5-flash",
    });

    delete process.env.GEMINI_API_KEY;
    process.env.OPENAI_MODEL = "gpt-4o-mini";
    assert.deepEqual(getLlmRuntimeStatus(), {
      configured: true,
      provider: "openai",
      model: "gpt-4o-mini",
    });
  });

  it("returns null gracefully in zero-key mode without external network calls", async () => {
    delete process.env.GEMINI_API_KEY;
    delete process.env.OPENAI_API_KEY;

    const summary = await enhanceBriefingSummaryKo({
      weather: {
        locationKo: "위례중앙광장",
        locationEn: "Wirye Central Plaza",
        source: "test",
        fetchedAt: "2026-01-01T00:00:00Z",
        days: [
          {
            date: "2026-01-01",
            labelKo: "오늘",
            tempMin: 2,
            tempMax: 9,
            precipProb: 10,
            precipMm: 0,
            weatherCode: 0,
            conditionKo: "맑음",
            conditionEn: "Clear",
          },
        ],
        airQuality: { pm10: 25, pm25: 12, gradeKo: "좋음", gradeEn: "Good", source: "test" },
      },
      news: [],
      plan: [],
      memories: [],
    });
    assert.equal(summary, null);

    const copilot = await planCopilotTurnWithLlm({
      ownerMessage: "김밥 2개 줄여줘",
      currentPlan: [],
      weather: {
        locationKo: "위례중앙광장",
        locationEn: "Wirye Central Plaza",
        source: "test",
        fetchedAt: "2026-01-01T00:00:00Z",
        days: [],
        airQuality: { pm10: 20, pm25: 10, gradeKo: "좋음", gradeEn: "Good", source: "test" },
      },
      memories: [],
    });
    assert.equal(copilot, null);
  });
});
