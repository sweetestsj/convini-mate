import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";

const OWNER_COMPONENT_FILES = [
  "src/components/owner/OwnerBottomNav.tsx",
  "src/components/owner/OwnerPasscodeGate.tsx",
  "src/components/owner/OwnerLegalFooter.tsx",
  "src/components/owner/OwnerFeedbackButton.tsx",
  "src/components/owner/TodayBriefingClient.tsx",
  "src/components/owner/HistoryClient.tsx",
  "src/components/owner/StoreGuideClient.tsx",
];

const OWNER_PAGE_FILES = [
  "src/app/page.tsx",
  "src/app/s/[storeId]/page.tsx",
  "src/app/history/page.tsx",
  "src/app/guide/page.tsx",
  "src/app/terms/page.tsx",
  "src/app/privacy/page.tsx",
];

function extractVisibleTextViolations(source: string): string[] {
  const violations: string[] = [];

  // 1. Check user-facing HTML/JSX attributes (aria-label, placeholder, title)
  const attrRegex = /\b(?:aria-label|placeholder|title)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  for (const match of source.matchAll(attrRegex)) {
    const value = match[1] ?? match[2] ?? "";
    if (/[A-Za-z]/.test(value)) {
      violations.push(`Attribute contains English: "${value}"`);
    }
  }

  // 2. Check Korean string literals that mix in English words (e.g., "AI 발주", "PDF 저장")
  // Ignore URLs, API paths, CSS/class names, and format identifiers
  const stringLiteralRegex = /(["'`])((?:\\.|(?!\1)[^\\])*)\1/g;
  for (const match of source.matchAll(stringLiteralRegex)) {
    const literal = match[2];
    const hasHangul = /[가-힣]/.test(literal);
    if (!hasHangul) continue;

    // Strip template literal interpolations like ${item.categoryKo} before checking for English
    const staticKoreanText = literal.replace(/\$\{[^}]*\}/g, "");
    if (/[A-Za-z]/.test(staticKoreanText)) {
      violations.push(`Korean UI string mixes English: "${literal}"`);
    }
  }

  // 3. Check JSX text nodes between > and < (excluding expressions and whitespace)
  const jsxTextRegex = />([^<>{}]+)</g;
  for (const match of source.matchAll(jsxTextRegex)) {
    const text = match[1].trim();
    if (!text) continue;
    // Ignore pure punctuation/math/comparison fragments from TS types or arrow functions
    if (/^[0-9.,:·~+\-−%()\[\]/\s]+$/.test(text)) continue;
    if (/^[=<>!&|?:;]+/.test(text)) continue;
    if (/[A-Za-z]{2,}/.test(text) && !/\b(?:return|const|let|type|interface|import|export|from|true|false|null)\b/.test(text)) {
      violations.push(`JSX text node contains English: "${text}"`);
    }
  }

  return violations;
}

describe("Owner UI pure-Korean & zero-admin-link regression guard", () => {
  for (const relPath of [...OWNER_COMPONENT_FILES, ...OWNER_PAGE_FILES]) {
    it(`${relPath} contains zero /admin links or references`, () => {
      const fullPath = path.resolve(process.cwd(), relPath);
      const source = fs.readFileSync(fullPath, "utf8");
      assert.equal(
        source.includes("/admin"),
        false,
        `${relPath} must never link to or reference /admin`
      );
    });
  }

  for (const relPath of OWNER_COMPONENT_FILES) {
    it(`${relPath} has zero English words leaking into visible Korean UI labels`, () => {
      const fullPath = path.resolve(process.cwd(), relPath);
      const source = fs.readFileSync(fullPath, "utf8");
      const violations = extractVisibleTextViolations(source);
      assert.deepEqual(
        violations,
        [],
        `Pure-Korean UI violations in ${relPath}:\n${violations.join("\n")}`
      );
    });
  }

  it("store-guide-data rotates 3 daily terms and 1 daily quiz with zero English letters", async () => {
    const {
      DAILY_QUIZZES_KO,
      getDailyQuiz,
      getDailyStoreTerms,
      SAFETY_GUIDES_KO,
      STORE_TERMS_KO,
    } = await import("../src/lib/store-guide-data");

    const day1Terms = getDailyStoreTerms("2026-12-19", 3);
    const day2Terms = getDailyStoreTerms("2026-12-20", 3);
    assert.equal(day1Terms.length, 3);
    assert.notDeepEqual(
      day1Terms.map((t) => t.id),
      day2Terms.map((t) => t.id)
    );

    const quiz = getDailyQuiz("2026-12-19");
    assert.ok(quiz.questionKo && quiz.answerKo);

    for (const t of STORE_TERMS_KO) {
      assert.equal(/[A-Za-z]/.test(`${t.termKo}${t.zoneKo}${t.meaningKo}${t.tipKo}`), false);
    }
    for (const s of SAFETY_GUIDES_KO) {
      assert.equal(/[A-Za-z]/.test(`${s.titleKo}${s.urgencyKo}${s.stepsKo.join("")}`), false);
    }
    for (const q of DAILY_QUIZZES_KO) {
      assert.equal(/[A-Za-z]/.test(`${q.questionKo}${q.answerKo}${q.explanationKo}`), false);
    }
  });
});
