import { HistoryClient } from "@/components/owner/HistoryClient";
import { OwnerBottomNav } from "@/components/owner/OwnerBottomNav";
import { OwnerPasscodeGate } from "@/components/owner/OwnerPasscodeGate";

export default function HistoryPage() {
  return (
    <OwnerPasscodeGate>
      <main className="owner-shell">
        <HistoryClient />
        <OwnerBottomNav active="history" />
      </main>
    </OwnerPasscodeGate>
  );
}
