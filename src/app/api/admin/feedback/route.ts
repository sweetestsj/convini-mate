import { NextRequest, NextResponse } from "next/server";
import { requireAdminAuth } from "@/lib/admin-auth";
import {
  deleteOwnerFeedback,
  getOwnerFeedbackById,
  listOwnerFeedback,
  updateOwnerFeedback,
} from "@/lib/db";
import {
  createGitHubIssueForFeedback,
  isGitHubBridgeConfigured,
} from "@/lib/feedback-triage";
import type { FeedbackStatus } from "@/lib/types";

const VALID_STATUSES = new Set<FeedbackStatus>([
  "new",
  "triaged",
  "issue_created",
  "resolved",
  "dismissed",
]);

export async function GET(request: NextRequest) {
  const unauthorized = requireAdminAuth(request);
  if (unauthorized) return unauthorized;

  const feedback = listOwnerFeedback(80);
  return NextResponse.json({
    feedback,
    githubConfigured: isGitHubBridgeConfigured(),
  });
}

export async function PATCH(request: NextRequest) {
  const unauthorized = requireAdminAuth(request);
  if (unauthorized) return unauthorized;

  const body = (await request.json().catch(() => null)) as {
    id?: number;
    action?: "create_issue";
    status?: string;
  } | null;

  if (!body || typeof body.id !== "number") {
    return NextResponse.json({ error: "Numeric feedback id is required" }, { status: 400 });
  }

  const item = getOwnerFeedbackById(body.id);
  if (!item) {
    return NextResponse.json({ error: "Feedback item not found" }, { status: 404 });
  }

  if (body.action === "create_issue") {
    if (item.github_issue_url) {
      return NextResponse.json({ feedback: item, alreadyCreated: true });
    }
    const ghRes = await createGitHubIssueForFeedback(item);
    if (!ghRes.ok) {
      return NextResponse.json(
        { error: ghRes.reason ?? "Failed to create GitHub issue" },
        { status: 400 }
      );
    }
    const updated = updateOwnerFeedback(item.id, {
      status: "issue_created",
      github_issue_number: ghRes.issueNumber ?? null,
      github_issue_url: ghRes.issueUrl ?? null,
    });
    return NextResponse.json({ feedback: updated, feedbackList: listOwnerFeedback(80) });
  }

  if (body.status && VALID_STATUSES.has(body.status as FeedbackStatus)) {
    const updated = updateOwnerFeedback(item.id, {
      status: body.status as FeedbackStatus,
    });
    return NextResponse.json({ feedback: updated, feedbackList: listOwnerFeedback(80) });
  }

  return NextResponse.json({ error: "Invalid PATCH payload" }, { status: 400 });
}

export async function DELETE(request: NextRequest) {
  const unauthorized = requireAdminAuth(request);
  if (unauthorized) return unauthorized;

  const rawId = request.nextUrl.searchParams.get("id");
  const id = rawId ? Number(rawId) : NaN;
  if (!Number.isInteger(id)) {
    return NextResponse.json({ error: "Valid feedback id is required" }, { status: 400 });
  }

  const deleted = deleteOwnerFeedback(id);
  if (!deleted) {
    return NextResponse.json({ error: "Feedback not found" }, { status: 404 });
  }

  return NextResponse.json({ deleted: true, feedback: listOwnerFeedback(80) });
}
