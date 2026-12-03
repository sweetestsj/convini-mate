import { NextRequest, NextResponse } from "next/server";
import { ensureDailyBriefing } from "@/lib/briefing-engine";
import { getKstDateString } from "@/lib/date";
import { deliverMorningBriefing } from "@/lib/providers/delivery";

function isAuthorized(request: NextRequest): boolean {
  const expected = process.env.CRON_SECRET;
  if (!expected) return true;
  const authHeader = request.headers.get("authorization") ?? "";
  return authHeader === `Bearer ${expected}`;
}

async function handleMorningPush(request: NextRequest) {
  if (!isAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    let forceRegenerate = false;
    let actor: "system" | "admin" = "system";

    if (request.method === "POST") {
      try {
        const body = (await request.json()) as {
          forceRegenerate?: boolean;
          actor?: "system" | "admin";
        };
        forceRegenerate = Boolean(body.forceRegenerate);
        if (body.actor === "admin" || body.actor === "system") {
          actor = body.actor;
        }
      } catch {
        // Allow empty POST body
      }
    }

    const today = getKstDateString(0);
    const briefing = await ensureDailyBriefing(today, forceRegenerate);
    const origin = request.nextUrl.origin;

    const result = await deliverMorningBriefing({
      briefing,
      appBaseUrl: process.env.APP_BASE_URL || origin,
      actor,
    });

    return NextResponse.json(result);
  } catch (err) {
    console.error("Morning briefing delivery error:", err);
    return NextResponse.json(
      { error: "Failed to generate and deliver morning briefing" },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  return handleMorningPush(request);
}

export async function GET(request: NextRequest) {
  return handleMorningPush(request);
}
