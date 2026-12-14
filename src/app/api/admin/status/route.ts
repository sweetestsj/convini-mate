import { NextRequest, NextResponse } from "next/server";
import { requireAdminAuth } from "@/lib/admin-auth";
import { resolveDeliveryProvider } from "@/lib/providers/delivery";
import { getLlmRuntimeStatus } from "@/lib/providers/llm";
import { getNeisRuntimeStatus } from "@/lib/providers/neis";

export async function GET(request: NextRequest) {
  const unauthorized = requireAdminAuth(request);
  if (unauthorized) return unauthorized;

  const llm = getLlmRuntimeStatus();
  const delivery = resolveDeliveryProvider();
  const neis = getNeisRuntimeStatus();
  return NextResponse.json({
    llm,
    delivery: {
      provider: delivery.name,
      channel: delivery.channel,
    },
    neis,
  });
}
