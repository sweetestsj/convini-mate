import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { sanitizeKoreanCopy, containsEnglishLetters } from "../src/lib/providers/llm";
import { filterFreshNews, parseGoogleNewsRss } from "../src/lib/providers/news";

describe("providers/news freshness", () => {
  it("drops stale articles older than 14 days and sorts newest first", () => {
    const now = new Date("2026-12-07T00:00:00Z");
    const xml = `
      <rss><channel>
        <item>
          <title>위례신도시 2년 전 옛날 기사 - 옛날신문</title>
          <link>https://example.com/old</link>
          <pubDate>Mon, 01 Jan 2024 09:00:00 GMT</pubDate>
          <source>옛날신문</source>
        </item>
        <item>
          <title>위례중앙광장 이번 주 주민 행사 안내 - 성남소식</title>
          <link>https://example.com/mid</link>
          <pubDate>Fri, 04 Dec 2026 09:00:00 GMT</pubDate>
          <source>성남소식</source>
        </item>
        <item>
          <title>위례동 초등학교 학예회 교통 안내 - 위례뉴스</title>
          <link>https://example.com/new</link>
          <pubDate>Sun, 06 Dec 2026 12:00:00 GMT</pubDate>
          <source>위례뉴스</source>
        </item>
      </channel></rss>
    `;

    const parsed = parseGoogleNewsRss(xml);
    assert.equal(parsed.length, 3);

    const fresh = filterFreshNews(parsed, now, 14);
    assert.equal(fresh.length, 2);
    assert.equal(fresh[0].title, "위례동 초등학교 학예회 교통 안내");
    assert.equal(fresh[1].title, "위례중앙광장 이번 주 주민 행사 안내");
  });
});

describe("providers/llm Korean sanitizer", () => {
  it("converts harmless unit/brand tokens into pure Korean while still catching English", () => {
    const cleaned = sanitizeKoreanCopy(
      "오늘 GS25 앞 기온은 5°C이고 PM2.5와 PM10 모두 보통입니다."
    );
    assert.equal(containsEnglishLetters(cleaned), false);
    assert.ok(cleaned.includes("편의점"));
    assert.ok(cleaned.includes("초미세먼지"));
    assert.ok(cleaned.includes("미세먼지"));
    assert.ok(cleaned.includes("5도"));

    const leaked = sanitizeKoreanCopy("Order more kimbap today.");
    assert.equal(containsEnglishLetters(leaked), true);
  });
});

import { classifyTrendTag, mergeAndDedupeTrends } from "../src/lib/providers/trends";

describe("providers/trends classification and dedupe", () => {
  it("classifies celebrity/collab, beverage, new release, and viral snack tags accurately", () => {
    assert.equal(classifyTrendTag("인기 셰프 예능 협업 도시락 출시"), "연예인·방송");
    assert.equal(classifyTrendTag("제로 탄산 하이볼 음료 인기"), "인기음료");
    assert.equal(classifyTrendTag("편의점 한정 신상 디저트 출시"), "신상");
    assert.equal(classifyTrendTag("두바이 초콜릿 과자 품절 대란"), "유행간식");
  });

  it("merges Gemini-grounded trends ahead of RSS trends and deduplicates titles", () => {
    const ts = new Date().toISOString();
    const merged = mergeAndDedupeTrends(
      [
        {
          titleKo: "인기 셰프 협업 매운 컵라면",
          summaryKo: "예능 방송 이후 품절 대란",
          tagKo: "연예인·방송",
          sourceName: "실시간 유행 검색",
          publishedAt: ts,
          origin: "gemini_search",
        },
      ],
      [
        {
          titleKo: "인기 셰프 협업 매운 컵라면",
          summaryKo: "중복 기사",
          tagKo: "연예인·방송",
          sourceName: "뉴스",
          publishedAt: ts,
          origin: "rss",
        },
        {
          titleKo: "편의점 신상 말차 크림빵",
          summaryKo: "최근 소식",
          tagKo: "신상",
          sourceName: "뉴스",
          publishedAt: ts,
          origin: "rss",
        },
      ]
    );

    assert.equal(merged.length, 2);
    assert.equal(merged[0].origin, "gemini_search");
    assert.equal(merged[1].titleKo, "편의점 신상 말차 크림빵");
  });
});

