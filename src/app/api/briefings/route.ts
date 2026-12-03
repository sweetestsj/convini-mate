import { NextResponse } from "next/server";
import { ensureDailyBriefing } from "@/lib/briefing-engine";
import { getKstDateString } from "@/lib/date";
import { listBriefings } from "@/lib/db";

export async function GET() {
  try {
    await ensureDailyBriefing(getKstDateString(0), false);
    const briefings = listBriefings(30);
    return NextResponse.json({ briefings });
  } catch (err) {
    console.error("GET /api/briefings error:", err);
    return NextResponse.json({ error: "Failed to list briefings" }, { status: 500 });
  }
}
