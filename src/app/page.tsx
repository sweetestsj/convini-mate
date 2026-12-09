import { OwnerBottomNav } from "@/components/owner/OwnerBottomNav";
import { OwnerPasscodeGate } from "@/components/owner/OwnerPasscodeGate";
import { TodayBriefingClient } from "@/components/owner/TodayBriefingClient";

export default function HomePage() {
  return (
    <OwnerPasscodeGate>
      <main className="owner-shell">
        <TodayBriefingClient />
        <OwnerBottomNav active="today" />
      </main>
    </OwnerPasscodeGate>
  );
}
