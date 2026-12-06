import { NextRequest, NextResponse } from "next/server";
import { requireAdminAuth } from "@/lib/admin-auth";
import { resetDailyBriefing } from "@/lib/briefing-engine";
import { getKstDateString } from "@/lib/date";

export async function POST(request: NextRequest) {
  const unauthorized = requireAdminAuth(request);
  if (unauthorized) return unauthorized;

  try {
    const today = getKstDateString(0);
    const briefing = await resetDailyBriefing(today);
    return NextResponse.json({ briefing, resetDate: today });
  } catch (err) {
    console.error("POST /api/admin/reset-today error:", err);
    return NextResponse.json(
      { error: "Failed to reset today's briefing" },
      { status: 500 }
    );
  }
}
