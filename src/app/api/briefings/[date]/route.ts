import { NextRequest, NextResponse } from "next/server";
import {
  finalizeBriefing,
  markBriefingOpened,
  updateBriefingPlanItem,
} from "@/lib/briefing-engine";
import {
  getBriefingByDate,
  listCopilotMessages,
  listStateEvents,
} from "@/lib/db";
import { getRequestedStoreId, requireOwnerOrAdminAuth } from "@/lib/owner-auth";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ date: string }> }
) {
  const storeId = getRequestedStoreId(request);
  const unauthorized = requireOwnerOrAdminAuth(request, storeId);
  if (unauthorized) return unauthorized;

  try {
    const { date } = await context.params;
    const briefing = getBriefingByDate(date, storeId);
    if (!briefing) {
      return NextResponse.json({ error: "Briefing not found" }, { status: 404 });
    }
    const messages = listCopilotMessages(date, storeId);
    const events = listStateEvents(date, storeId);
    return NextResponse.json({ briefing, messages, events });
  } catch (err) {
    console.error("GET /api/briefings/[date] error:", err);
    return NextResponse.json({ error: "Failed to fetch briefing detail" }, { status: 500 });
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ date: string }> }
) {
  const storeId = getRequestedStoreId(request);
  const unauthorized = requireOwnerOrAdminAuth(request, storeId);
  if (unauthorized) return unauthorized;

  try {
    const { date } = await context.params;
    const body = (await request.json()) as {
      action?: "open" | "finalize" | "update_item";
      itemId?: string;
      newQty?: number;
    };

    if (body.action === "open") {
      const briefing = markBriefingOpened(date, storeId);
      if (!briefing) return NextResponse.json({ error: "Briefing not found" }, { status: 404 });
      return NextResponse.json({ briefing });
    }

    if (body.action === "finalize") {
      const result = finalizeBriefing(date, storeId);
      if (!result) return NextResponse.json({ error: "Briefing not found" }, { status: 404 });
      return NextResponse.json(result);
    }

    if (body.itemId !== undefined && typeof body.newQty === "number") {
      const briefing = updateBriefingPlanItem({
        briefingDate: date,
        itemId: body.itemId,
        newQty: body.newQty,
        storeId,
      });
      if (!briefing) return NextResponse.json({ error: "Briefing not found" }, { status: 404 });
      return NextResponse.json({ briefing });
    }

    return NextResponse.json({ error: "Invalid patch payload" }, { status: 400 });
  } catch (err) {
    console.error("PATCH /api/briefings/[date] error:", err);
    return NextResponse.json({ error: "Failed to update briefing" }, { status: 500 });
  }
}
