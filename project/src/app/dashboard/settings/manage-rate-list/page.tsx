import { Suspense } from "react";
import { ZonesAndRatesManager } from "@/components/settings/ZonesAndRatesManager";

export default function ManageRateListPage() {
  return (
    <Suspense fallback={<div className="p-6 text-xs text-muted-foreground">Loading...</div>}>
      <ZonesAndRatesManager defaultTab="rates" />
    </Suspense>
  );
}
