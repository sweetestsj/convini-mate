import { NextRequest, NextResponse } from "next/server";
import { evaluateBriefing } from "@/lib/briefing-engine";
import { requireOwnerOrAdminAuth } from "@/lib/owner-auth";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ date: string }> }
) {
  const unauthorized = requireOwnerOrAdminAuth(request);
  if (unauthorized) return unauthorized;

  try {
    const { date } = await context.params;
    const body = (await request.json()) as {
      rating?: number;
      memo?: string;
    };

    if (typeof body.rating !== "number" || body.rating < 1 || body.rating > 5) {
      return NextResponse.json({ error: "Rating must be between 1 and 5" }, { status: 400 });
    }

    const result = evaluateBriefing({
      briefingDate: date,
      rating: body.rating,
      memo: body.memo ?? "",
    });

    if (!result) {
      return NextResponse.json({ error: "Briefing not found" }, { status: 404 });
    }

    return NextResponse.json(result);
  } catch (err) {
    console.error("POST /api/briefings/[date]/evaluate error:", err);
    return NextResponse.json({ error: "Failed to save evaluation" }, { status: 500 });
  }
}
