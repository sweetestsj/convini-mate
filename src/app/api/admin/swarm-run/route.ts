import { NextRequest, NextResponse } from "next/server";
import { listSwarmRuns } from "@/lib/db";
import { runOfflineAgentSwarm } from "@/lib/swarm-pipeline";

export async function GET() {
  try {
    const runs = listSwarmRuns(10);
    return NextResponse.json({ runs });
  } catch (err) {
    console.error("GET /api/admin/swarm-run error:", err);
    return NextResponse.json({ error: "Failed to fetch swarm runs" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    let autoApplyProposals = false;
    try {
      const body = (await request.json()) as { autoApplyProposals?: boolean };
      autoApplyProposals = Boolean(body.autoApplyProposals);
    } catch {
      // Allow empty POST body
    }

    const report = runOfflineAgentSwarm(autoApplyProposals);
    return NextResponse.json({ report }, { status: 201 });
  } catch (err) {
    console.error("POST /api/admin/swarm-run error:", err);
    return NextResponse.json({ error: "Failed to execute offline Agent Swarm" }, { status: 500 });
  }
}
