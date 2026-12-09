import { NextRequest, NextResponse } from "next/server";
import { ensureDailyBriefing, markBriefingOpened } from "@/lib/briefing-engine";
import { getKstDateString } from "@/lib/date";
import { listCopilotMessages } from "@/lib/db";
import { requireOwnerOrAdminAuth } from "@/lib/owner-auth";

export async function GET(request: NextRequest) {
  const unauthorized = requireOwnerOrAdminAuth(request);
  if (unauthorized) return unauthorized;

  try {
    const today = getKstDateString(0);
    let briefing = await ensureDailyBriefing(today, false);

    const trackOpen = request.nextUrl.searchParams.get("trackOpen") === "1";
    if (trackOpen) {
      briefing = markBriefingOpened(today) ?? briefing;
    }

    const messages = listCopilotMessages(today);
    return NextResponse.json({ briefing, messages });
  } catch (err) {
    console.error("GET /api/briefings/today error:", err);
    return NextResponse.json({ error: "Failed to load today's briefing" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const unauthorized = requireOwnerOrAdminAuth(request);
  if (unauthorized) return unauthorized;

  try {
    const today = getKstDateString(0);
    const briefing = await ensureDailyBriefing(today, true);
    const messages = listCopilotMessages(today);
    return NextResponse.json({ briefing, messages });
  } catch (err) {
    console.error("POST /api/briefings/today error:", err);
    return NextResponse.json({ error: "Failed to regenerate briefing" }, { status: 500 });
  }
}
