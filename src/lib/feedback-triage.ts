import type {
  FeedbackCategoryKo,
  FeedbackTriageType,
  OwnerFeedbackItem,
} from "./types";

const DEFAULT_GITHUB_REPO = "sweetestsj/convini-mate";

export interface TriageOutcome {
  triageType: FeedbackTriageType;
  triageSummaryEn: string;
  triagePriority: "high" | "medium" | "low";
}

/**
 * Deterministic zero-key triage classifier for Korean convenience store owner feedback.
 */
export function triageOwnerFeedbackDeterministic(params: {
  categoryKo: FeedbackCategoryKo;
  messageKo: string;
  pagePath?: string;
}): TriageOutcome {
  const msg = params.messageKo.trim();
  const page = params.pagePath || "/";

  if (
    params.categoryKo === "오류·버그" ||
    /오류|버그|안\s*돼|안돼|안\s*열|안열|깨짐|깨져|멈춤|멈춰|로딩|먹통|하얀\s*화면|에러|안\s*나와|안나와/.test(
      msg
    )
  ) {
    return {
      triageType: "bug",
      triageSummaryEn: `Owner reported bug on ${page}: ${msg.slice(0, 90)}`,
      triagePriority: "high",
    };
  }

  if (/주식|부동산|코인|로또|운세|부동산\s*뉴스/.test(msg)) {
    return {
      triageType: "out_of_scope",
      triageSummaryEn: `Non-ordering/out-of-scope request on ${page}: ${msg.slice(0, 90)}`,
      triagePriority: "low",
    };
  }

  if (params.categoryKo === "추천 내용 개선") {
    return {
      triageType: "content_quality",
      triageSummaryEn: `Briefing/content quality feedback on ${page}: ${msg.slice(0, 90)}`,
      triagePriority: "medium",
    };
  }

  if (params.categoryKo === "기능 요청" || /추가|기능|버튼|있으면|원해|만들어|넣어/.test(msg)) {
    return {
      triageType: "feature_request",
      triageSummaryEn: `Owner feature request on ${page}: ${msg.slice(0, 90)}`,
      triagePriority: "medium",
    };
  }

  if (/추천|발주|날씨|뉴스|행사|일정|유행|트렌드|틀려|부정확|부족/.test(msg)) {
    return {
      triageType: "content_quality",
      triageSummaryEn: `Briefing/content quality feedback on ${page}: ${msg.slice(0, 90)}`,
      triagePriority: "medium",
    };
  }

  return {
    triageType: "other",
    triageSummaryEn: `Owner feedback on ${page}: ${msg.slice(0, 90)}`,
    triagePriority: "medium",
  };
}

/**
 * Optionally enriches triage with Gemini when GEMINI_API_KEY is configured,
 * falling back cleanly to deterministic triage on timeout/error/missing key.
 */
export async function triageOwnerFeedback(params: {
  categoryKo: FeedbackCategoryKo;
  messageKo: string;
  pagePath?: string;
  storeId?: string;
}): Promise<TriageOutcome> {
  const baseline = triageOwnerFeedbackDeterministic(params);
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return baseline;

  const model = process.env.GEMINI_MODEL?.trim() || "gemini-3.8-flash";
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const prompt = [
    "You are triaging feedback from a Korean convenience store owner using convini-mate (a daily ordering assistant).",
    `Category selected: ${params.categoryKo}`,
    `Page path: ${params.pagePath || "/"}`,
    `Store ID: ${params.storeId || "wirye-gwell"}`,
    `Owner message (Korean): ${params.messageKo}`,
    'Return strict JSON only: {"triageType":"bug"|"feature_request"|"content_quality"|"out_of_scope"|"other","triagePriority":"high"|"medium"|"low","triageSummaryEn":"concise 1-sentence English summary (<= 110 chars)"}',
  ].join("\n");

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.1,
          responseMimeType: "application/json",
        },
      }),
    });
    if (!res.ok) return baseline;
    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) return baseline;

    const parsed = JSON.parse(rawText) as Partial<TriageOutcome>;
    const validTypes = new Set<FeedbackTriageType>([
      "bug",
      "feature_request",
      "content_quality",
      "out_of_scope",
      "other",
    ]);
    const validPriorities = new Set<"high" | "medium" | "low">(["high", "medium", "low"]);

    return {
      triageType: validTypes.has(parsed.triageType as FeedbackTriageType)
        ? (parsed.triageType as FeedbackTriageType)
        : baseline.triageType,
      triagePriority: validPriorities.has(parsed.triagePriority as "high" | "medium" | "low")
        ? (parsed.triagePriority as "high" | "medium" | "low")
        : baseline.triagePriority,
      triageSummaryEn:
        typeof parsed.triageSummaryEn === "string" && parsed.triageSummaryEn.trim().length > 4
          ? parsed.triageSummaryEn.trim().slice(0, 140)
          : baseline.triageSummaryEn,
    };
  } catch {
    return baseline;
  } finally {
    clearTimeout(timer);
  }
}

export function isGitHubBridgeConfigured(): boolean {
  return Boolean(process.env.GITHUB_TOKEN?.trim());
}

export async function createGitHubIssueForFeedback(item: OwnerFeedbackItem): Promise<{
  ok: boolean;
  issueNumber?: number;
  issueUrl?: string;
  reason?: string;
}> {
  const token = process.env.GITHUB_TOKEN?.trim();
  if (!token) {
    return { ok: false, reason: "GITHUB_TOKEN is not configured" };
  }

  const repo = process.env.GITHUB_REPO?.trim() || DEFAULT_GITHUB_REPO;
  const titlePrefix = item.triage_type === "bug" ? "[Bug]" : "[Owner Feedback]";
  const titleCore = (item.triage_summary_en || item.message_ko).replace(/\s+/g, " ").slice(0, 80);
  const title = `${titlePrefix} ${titleCore}`;

  const body = [
    `## Owner Feedback (#${item.id})`,
    "",
    `**Original Korean Message:**`,
    `> ${item.message_ko.replace(/\n/g, "\n> ")}`,
    "",
    `### Auto-Captured Context`,
    `- **Store ID:** \`${item.store_id}\``,
    `- **Category:** ${item.category_ko}`,
    `- **AI Triage:** \`${item.triage_type}\` (priority: \`${item.triage_priority}\`)`,
    `- **Summary:** ${item.triage_summary_en || "—"}`,
    `- **Page:** \`${item.page_path}\``,
    `- **Viewport:** \`${item.viewport || "unknown"}\``,
    `- **User-Agent:** \`${item.user_agent || "unknown"}\``,
    `- **Submitted At:** ${item.created_at}`,
  ].join("\n");

  const labels = ["owner-feedback", item.triage_type === "bug" ? "bug" : "enhancement"];

  try {
    const res = await fetch(`https://api.github.com/repos/${repo}/issues`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github+json",
        "Content-Type": "application/json",
        "X-GitHub-Api-Version": "2022-11-28",
      },
      body: JSON.stringify({ title, body, labels }),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      return { ok: false, reason: `GitHub API ${res.status}: ${errText.slice(0, 140)}` };
    }

    const created = (await res.json()) as { number?: number; html_url?: string };
    return {
      ok: true,
      issueNumber: created.number,
      issueUrl: created.html_url,
    };
  } catch (err) {
    return { ok: false, reason: err instanceof Error ? err.message : "Network error" };
  }
}
