import { NextResponse } from "next/server";
import { resolveDeliveryProvider } from "@/lib/providers/delivery";
import { getLlmRuntimeStatus } from "@/lib/providers/llm";

export async function GET() {
  const llm = getLlmRuntimeStatus();
  const delivery = resolveDeliveryProvider();
  return NextResponse.json({
    llm,
    delivery: {
      provider: delivery.name,
      channel: delivery.channel,
    },
  });
}
