import assert from "node:assert/strict";
import { describe, it } from "node:test";

process.env.CONVINI_DB_PATH = ":memory:";
delete process.env.GEMINI_API_KEY;
delete process.env.GITHUB_TOKEN;

const {
  deleteOwnerFeedback,
  getOwnerFeedbackById,
  insertOwnerFeedback,
  listOwnerFeedback,
  updateOwnerFeedback,
} = await import("../src/lib/db");
const {
  createGitHubIssueForFeedback,
  isGitHubBridgeConfigured,
  triageOwnerFeedbackDeterministic,
} = await import("../src/lib/feedback-triage");

describe("Owner Feedback Pipeline", () => {
  it("classifies bug, feature_request, content_quality, and out_of_scope deterministically", () => {
    const bug = triageOwnerFeedbackDeterministic({
      categoryKo: "오류·버그",
      messageKo: "하단 탭이 두 줄로 깨져 보여요",
      pagePath: "/guide",
    });
    assert.equal(bug.triageType, "bug");
    assert.equal(bug.triagePriority, "high");

    const oos = triageOwnerFeedbackDeterministic({
      categoryKo: "기능 요청",
      messageKo: "주식 뉴스랑 부동산 뉴스도 넣어주세요",
      pagePath: "/",
    });
    assert.equal(oos.triageType, "out_of_scope");
    assert.equal(oos.triagePriority, "low");

    const quality = triageOwnerFeedbackDeterministic({
      categoryKo: "추천 내용 개선",
      messageKo: "내일 발주 추천에 학교 행사 반영이 부족해요",
      pagePath: "/",
    });
    assert.equal(quality.triageType, "content_quality");

    const feat = triageOwnerFeedbackDeterministic({
      categoryKo: "기능 요청",
      messageKo: "발주 마감 알림 버튼이 있으면 좋겠어요",
      pagePath: "/",
    });
    assert.equal(feat.triageType, "feature_request");
  });

  it("persists, updates, lists, and deletes owner_feedback rows in SQLite", () => {
    const created = insertOwnerFeedback({
      store_id: "wirye-gwell",
      category_ko: "기능 요청",
      message_ko: "날씨 글씨가 조금 더 크면 좋겠어요",
      page_path: "/",
      viewport: "390x844",
      triage_type: "feature_request",
      triage_summary_en: "Owner wants larger weather font size on home page",
      triage_priority: "medium",
    });

    assert.ok(created.id > 0);
    assert.equal(created.store_id, "wirye-gwell");
    assert.equal(created.viewport, "390x844");

    const updated = updateOwnerFeedback(created.id, {
      status: "resolved",
      github_issue_number: 99,
      github_issue_url: "https://github.com/sweetestsj/convini-mate/issues/99",
    });
    assert.equal(updated?.status, "resolved");
    assert.equal(updated?.github_issue_number, 99);

    const list = listOwnerFeedback(20, "wirye-gwell");
    assert.ok(list.some((f) => f.id === created.id));

    assert.equal(deleteOwnerFeedback(created.id), true);
    assert.equal(getOwnerFeedbackById(created.id), null);
  });

  it("handles missing GITHUB_TOKEN safely without throwing", async () => {
    assert.equal(isGitHubBridgeConfigured(), false);
    const created = insertOwnerFeedback({
      store_id: "wirye-gwell",
      category_ko: "오류·버그",
      message_ko: "로딩이 멈춤",
      page_path: "/",
      triage_type: "bug",
      triage_summary_en: "Loading stuck on /",
      triage_priority: "high",
    });

    const ghRes = await createGitHubIssueForFeedback(created);
    assert.equal(ghRes.ok, false);
    assert.ok(ghRes.reason?.includes("GITHUB_TOKEN"));
  });
});
