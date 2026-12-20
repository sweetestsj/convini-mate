import { NextRequest, NextResponse } from "next/server";
import { getStoreById, insertOwnerFeedback, updateOwnerFeedback } from "@/lib/db";
import {
  createGitHubIssueForFeedback,
  isGitHubBridgeConfigured,
  triageOwnerFeedback,
} from "@/lib/feedback-triage";
import { getRequestedStoreId, requireOwnerOrAdminAuth } from "@/lib/owner-auth";
import { DEFAULT_STORE_ID, type FeedbackCategoryKo } from "@/lib/types";

const VALID_CATEGORIES = new Set<FeedbackCategoryKo>([
  "오류·버그",
  "기능 요청",
  "추천 내용 개선",
  "기타",
]);

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json().catch(() => null)) as {
      storeId?: string;
      categoryKo?: string;
      messageKo?: string;
      pagePath?: string;
      viewport?: string;
    } | null;

    if (!body) {
      return NextResponse.json({ error: "잘못된 요청입니다." }, { status: 400 });
    }

    const requestedStoreId =
      body.storeId && /^[a-z0-9][a-z0-9_-]{0,47}$/i.test(body.storeId.trim())
        ? body.storeId.trim()
        : getRequestedStoreId(request);

    const unauthorized = requireOwnerOrAdminAuth(request, requestedStoreId);
    if (unauthorized) return unauthorized;

    const messageKo = (body.messageKo ?? "").trim();
    if (messageKo.length < 2 || messageKo.length > 2000) {
      return NextResponse.json(
        { error: "의견을 2자 이상 2000자 이하로 입력해 주세요." },
        { status: 400 }
      );
    }

    const categoryKo: FeedbackCategoryKo = VALID_CATEGORIES.has(
      body.categoryKo as FeedbackCategoryKo
    )
      ? (body.categoryKo as FeedbackCategoryKo)
      : "기타";

    const pagePath = (body.pagePath ?? "/").trim().slice(0, 120) || "/";
    const viewport = body.viewport?.trim().slice(0, 40) || null;
    const userAgent = request.headers.get("user-agent")?.slice(0, 240) ?? null;

    const triage = await triageOwnerFeedback({
      categoryKo,
      messageKo,
      pagePath,
      storeId: requestedStoreId,
    });

    let feedback = insertOwnerFeedback({
      store_id: requestedStoreId,
      category_ko: categoryKo,
      message_ko: messageKo,
      page_path: pagePath,
      viewport,
      user_agent: userAgent,
      triage_type: triage.triageType,
      triage_summary_en: triage.triageSummaryEn,
      triage_priority: triage.triagePriority,
      status: "triaged",
    });

    // Auto-promote to GitHub Issue for trusted beta stores (free_forever / default family store)
    // when GITHUB_TOKEN is configured; public stores wait for operator 1-click promotion in /admin.
    const store = getStoreById(requestedStoreId);
    const isTrustedBeta =
      requestedStoreId === DEFAULT_STORE_ID || store?.plan_tier === "free_forever";

    if (isTrustedBeta && isGitHubBridgeConfigured()) {
      const ghRes = await createGitHubIssueForFeedback(feedback);
      if (ghRes.ok && ghRes.issueNumber && ghRes.issueUrl) {
        feedback =
          updateOwnerFeedback(feedback.id, {
            status: "issue_created",
            github_issue_number: ghRes.issueNumber,
            github_issue_url: ghRes.issueUrl,
          }) ?? feedback;
      }
    }

    return NextResponse.json({ feedback }, { status: 201 });
  } catch (err) {
    console.error("POST /api/owner/feedback error:", err);
    return NextResponse.json({ error: "의견 저장 중 문제가 발생했습니다." }, { status: 500 });
  }
}
