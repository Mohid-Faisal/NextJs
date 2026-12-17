import { Suspense } from "react";
import { ZonesAndRatesManager } from "@/components/settings/ZonesAndRatesManager";

export default function ManageZonesPage() {
  return (
    <Suspense fallback={<div className="p-6 text-xs text-muted-foreground">Loading...</div>}>
      <ZonesAndRatesManager defaultTab="zones" />
    </Suspense>
  );
}
