import { HistoryClient } from "@/components/owner/HistoryClient";
import { OwnerBottomNav } from "@/components/owner/OwnerBottomNav";

export default function HistoryPage() {
  return (
    <main className="owner-shell">
      <HistoryClient />
      <OwnerBottomNav active="history" />
    </main>
  );
}
