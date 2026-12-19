import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { OwnerBottomNav } from "@/components/owner/OwnerBottomNav";
import { OwnerPasscodeGate } from "@/components/owner/OwnerPasscodeGate";
import { TodayBriefingClient } from "@/components/owner/TodayBriefingClient";
import { getKstDateString } from "@/lib/date";
import { getBriefingByDate, getStoreById, listCopilotMessages } from "@/lib/db";
import { isOwnerCookieStoreAuthorized } from "@/lib/owner-auth";

export const dynamic = "force-dynamic";

export default async function StoreBriefingPage({
  params,
}: {
  params: Promise<{ storeId: string }>;
}) {
  const { storeId } = await params;
  const store = getStoreById(storeId);
  if (!store || store.active !== 1) {
    notFound();
  }

  const cookieStore = await cookies();
  const authorized = isOwnerCookieStoreAuthorized(cookieStore, store.id);

  const today = getKstDateString(0);
  const initialBriefing = authorized ? getBriefingByDate(today, store.id) : null;
  const initialMessages =
    authorized && initialBriefing ? listCopilotMessages(today, store.id) : [];

  return (
    <OwnerPasscodeGate
      initialUnlocked={authorized}
      storeId={store.id}
      storeNameKo={store.store_name_ko}
    >
      <main className="owner-shell">
        <TodayBriefingClient
          initialBriefing={initialBriefing}
          initialMessages={initialMessages}
          storeId={store.id}
          storeNameKo={store.store_name_ko}
          cutoffTimeKo={store.cutoff_time_ko}
        />
        <OwnerBottomNav active="today" />
      </main>
    </OwnerPasscodeGate>
  );
}
