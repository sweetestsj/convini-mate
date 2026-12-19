import { NextRequest, NextResponse } from "next/server";
import { ensureDailyBriefing } from "@/lib/briefing-engine";
import { getKstDateString } from "@/lib/date";
import { listBriefings } from "@/lib/db";
import { getRequestedStoreId, requireOwnerOrAdminAuth } from "@/lib/owner-auth";

export async function GET(request: NextRequest) {
  const storeId = getRequestedStoreId(request);
  const unauthorized = requireOwnerOrAdminAuth(request, storeId);
  if (unauthorized) return unauthorized;

  try {
    await ensureDailyBriefing(getKstDateString(0), false, storeId);
    const briefings = listBriefings(30, storeId);
    return NextResponse.json({ briefings });
  } catch (err) {
    console.error("GET /api/briefings error:", err);
    return NextResponse.json({ error: "Failed to list briefings" }, { status: 500 });
  }
}
