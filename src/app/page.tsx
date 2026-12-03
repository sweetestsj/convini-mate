import { OwnerBottomNav } from "@/components/owner/OwnerBottomNav";
import { TodayBriefingClient } from "@/components/owner/TodayBriefingClient";

export default function HomePage() {
  return (
    <main className="owner-shell">
      <TodayBriefingClient />
      <OwnerBottomNav active="today" />
    </main>
  );
}
