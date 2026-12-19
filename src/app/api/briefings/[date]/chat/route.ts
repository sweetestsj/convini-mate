import { NextRequest, NextResponse } from "next/server";
import { processCopilotMessage } from "@/lib/copilot-engine";
import { getRequestedStoreId, requireOwnerOrAdminAuth } from "@/lib/owner-auth";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ date: string }> }
) {
  const storeId = getRequestedStoreId(request);
  const unauthorized = requireOwnerOrAdminAuth(request, storeId);
  if (unauthorized) return unauthorized;

  try {
    const { date } = await context.params;
    const body = (await request.json()) as {
      message?: string;
      inputMode?: "text" | "voice";
    };

    if (!body.message || !body.message.trim()) {
      return NextResponse.json({ error: "Message is required" }, { status: 400 });
    }

    const result = await processCopilotMessage({
      briefingDate: date,
      message: body.message,
      inputMode: body.inputMode ?? "text",
      storeId,
    });

    if (!result) {
      return NextResponse.json({ error: "Briefing not found" }, { status: 404 });
    }

    return NextResponse.json(result);
  } catch (err) {
    console.error("POST /api/briefings/[date]/chat error:", err);
    return NextResponse.json({ error: "Failed to process copilot message" }, { status: 500 });
  }
}
