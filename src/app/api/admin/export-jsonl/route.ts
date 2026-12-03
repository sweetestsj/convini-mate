import { NextRequest, NextResponse } from "next/server";
import { requireAdminAuth } from "@/lib/admin-auth";
import { buildCanonicalEpisodes, exportEpisodesJsonl } from "@/lib/swarm-pipeline";

export async function GET(request: NextRequest) {
  const unauthorized = requireAdminAuth(request);
  if (unauthorized) return unauthorized;

  try {
    const preview = request.nextUrl.searchParams.get("preview") === "1";
    if (preview) {
      const episodes = buildCanonicalEpisodes(30);
      return NextResponse.json({
        count: episodes.length,
        episodes,
        sampleJsonl: episodes.slice(0, 2).map((e) => JSON.stringify(e)).join("\n"),
      });
    }

    const jsonl = exportEpisodesJsonl(60);
    return new NextResponse(jsonl, {
      status: 200,
      headers: {
        "Content-Type": "application/x-ndjson; charset=utf-8",
        "Content-Disposition": 'attachment; filename="convini-mate-episodes.jsonl"',
      },
    });
  } catch (err) {
    console.error("GET /api/admin/export-jsonl error:", err);
    return NextResponse.json({ error: "Failed to export JSONL episodes" }, { status: 500 });
  }
}
