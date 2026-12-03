import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";

const OWNER_COMPONENT_FILES = [
  "src/components/owner/OwnerBottomNav.tsx",
  "src/components/owner/TodayBriefingClient.tsx",
  "src/components/owner/HistoryClient.tsx",
];

const OWNER_PAGE_FILES = [
  "src/app/page.tsx",
  "src/app/history/page.tsx",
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
});
