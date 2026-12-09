import { NextRequest, NextResponse } from "next/server";
import { markBriefingOpened, resetDailyBriefing } from "@/lib/briefing-engine";
import { getKstDateString } from "@/lib/date";
import { requireOwnerOrAdminAuth } from "@/lib/owner-auth";

export async function POST(request: NextRequest) {
  const unauthorized = requireOwnerOrAdminAuth(request);
  if (unauthorized) return unauthorized;

  try {
    const today = getKstDateString(0);
    await resetDailyBriefing(today);
    const briefing = markBriefingOpened(today);
    return NextResponse.json({ briefing, messages: [] });
  } catch (err) {
    console.error("POST /api/briefings/today/reset error:", err);
    return NextResponse.json(
      { error: "Failed to reset today's briefing" },
      { status: 500 }
    );
  }
}
