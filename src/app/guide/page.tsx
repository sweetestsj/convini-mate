import { OwnerBottomNav } from "@/components/owner/OwnerBottomNav";
import { OwnerPasscodeGate } from "@/components/owner/OwnerPasscodeGate";
import { StoreGuideClient } from "@/components/owner/StoreGuideClient";

export default function GuidePage() {
  return (
    <OwnerPasscodeGate>
      <main className="owner-shell">
        <StoreGuideClient />
        <OwnerBottomNav active="guide" />
      </main>
    </OwnerPasscodeGate>
  );
}
