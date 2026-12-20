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

  it("classifies local civic issues and sanitizes HQ/industry news into pure Korean", () => {
    const civicXml = `
      <rss><channel>
        <item>
          <title>하남시 위례동 종량제 쓰레기봉투 수급 점검 안내 - 하남소식</title>
          <link>https://example.com/civic</link>
          <pubDate>Thu, 17 Dec 2026 09:00:00 GMT</pubDate>
          <source>하남소식</source>
        </item>
      </channel></rss>
    `;
    const civicItems = parseGoogleNewsRss(civicXml, "위례·지역이슈");
    assert.equal(civicItems.length, 1);
    assert.equal(civicItems[0].impactTagKo, "지역이슈");
    assert.equal(civicItems[0].sectionKo, "위례·지역이슈");

    const hqXml = `
      <rss><channel>
        <item>
          <title>GS리테일 GS25 겨울 간편식 PB 신상품 확대 - 경제뉴스</title>
          <link>https://example.com/hq</link>
          <pubDate>Thu, 17 Dec 2026 09:00:00 GMT</pubDate>
          <source>경제뉴스</source>
        </item>
      </channel></rss>
    `;
    const hqItems = parseGoogleNewsRss(hqXml, "편의점·본사");
    assert.equal(hqItems.length, 1);
    assert.equal(hqItems[0].impactTagKo, "본사·업계");
    assert.equal(containsEnglishLetters(hqItems[0].title), false);
  });
});

describe("providers/llm Korean sanitizer", () => {
  it("converts harmless unit/brand tokens into pure Korean while still catching English", () => {
    const cleaned = sanitizeKoreanCopy(
      "오늘 GS25 앞 기온은 5°C이고 PM2.5와 PM10 모두 보통입니다. SNS 인기 간식도 확인하세요."
    );
    assert.equal(containsEnglishLetters(cleaned), false);
    assert.ok(cleaned.includes("편의점"));
    assert.ok(cleaned.includes("초미세먼지"));
    assert.ok(cleaned.includes("미세먼지"));
    assert.ok(cleaned.includes("5도"));
    assert.ok(cleaned.includes("온라인"));

    const leaked = sanitizeKoreanCopy("Order more kimbap today.");
    assert.equal(containsEnglishLetters(leaked), true);
  });

  it("normalizes spelled-out Sino-Korean temperatures into natural Arabic numerals without harming normal words", () => {
    const fixed = sanitizeKoreanCopy(
      "사장님, 오늘 아침은 영하 칠 도의 매서운 추위로 시작하지만 낮에는 영상 사 도로 올라가고 내일은 영하 십이 도에서 영상 이십삼 도, 모레는 영상 영 도입니다. 오늘 일도 많고 바쁘실 텐데 힘내세요."
    );
    assert.ok(fixed.includes("영하 7도의"), `Expected 영하 7도의 in: ${fixed}`);
    assert.ok(fixed.includes("영상 4도로"), `Expected 영상 4도로 in: ${fixed}`);
    assert.ok(fixed.includes("영하 12도에서"), `Expected 영하 12도에서 in: ${fixed}`);
    assert.ok(fixed.includes("영상 23도"), `Expected 영상 23도 in: ${fixed}`);
    assert.ok(fixed.includes("영상 0도입니다"), `Expected 영상 0도입니다 in: ${fixed}`);
    assert.ok(fixed.includes("오늘 일도 많고"), `Expected normal word '일도' untouched in: ${fixed}`);
  });
});

import { classifyTrendTag, mergeAndDedupeTrends } from "../src/lib/providers/trends";

describe("providers/trends classification and dedupe", () => {
  it("classifies character/goods, celebrity/collab, viral online, beverage, new release, and snack tags accurately", () => {
    assert.equal(classifyTrendTag("산리오 쿠로미 키링 띠부씰 간식"), "캐릭터·굿즈");
    assert.equal(classifyTrendTag("인기 셰프 예능 협업 도시락 출시"), "연예인·방송");
    assert.equal(classifyTrendTag("두바이 초콜릿 과자 품절 대란"), "온라인화제");
    assert.equal(classifyTrendTag("제로 탄산 하이볼 음료 인기"), "인기음료");
    assert.equal(classifyTrendTag("편의점 한정 신상 디저트 출시"), "신상");
    assert.equal(classifyTrendTag("고소한 버터 쿠키 과자"), "유행간식");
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

