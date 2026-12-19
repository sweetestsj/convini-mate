import { cookies } from "next/headers";
import { OwnerBottomNav } from "@/components/owner/OwnerBottomNav";
import { OwnerPasscodeGate } from "@/components/owner/OwnerPasscodeGate";
import { TodayBriefingClient } from "@/components/owner/TodayBriefingClient";
import { getKstDateString } from "@/lib/date";
import { getBriefingByDate, listCopilotMessages } from "@/lib/db";
import { isOwnerCookieStoreAuthorized } from "@/lib/owner-auth";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const cookieStore = await cookies();
  const authorized = isOwnerCookieStoreAuthorized(cookieStore);

  const today = getKstDateString(0);
  const initialBriefing = authorized ? getBriefingByDate(today) : null;
  const initialMessages = authorized && initialBriefing ? listCopilotMessages(today) : [];

  return (
    <OwnerPasscodeGate initialUnlocked={authorized}>
      <main className="owner-shell">
        <TodayBriefingClient
          initialBriefing={initialBriefing}
          initialMessages={initialMessages}
        />
        <OwnerBottomNav active="today" />
      </main>
    </OwnerPasscodeGate>
  );
}
