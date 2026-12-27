import { Suspense } from "react";
import { ServicesAndStatusesView } from "@/components/settings/ServicesAndStatusesView";

export default function ServicesAndStatusesPage() {
  return (
    <Suspense fallback={<div className="p-6 text-xs text-muted-foreground">Loading services &amp; statuses…</div>}>
      <ServicesAndStatusesView />
    </Suspense>
  );
}
