"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import TrackingResultsDialog from "@/components/TrackingResultsDialog";
import { AuthShell } from "@/components/shared/AuthShell";

export default function TrackingPageClient() {
  const bookingId = useSearchParams().get("bookingId") ?? "";
  const [org, setOrg] = useState<{ id: number; name: string; logoUrl: string | null } | null>(null);

  const orgBadge = org ? (
    <div className="flex items-center gap-3">
      {org.logoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={org.logoUrl} alt={org.name} className="h-12 w-auto max-w-[160px] object-contain" />
      ) : (
        <div className="h-11 w-11 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400 rounded-xl flex items-center justify-center font-bold text-lg border border-indigo-100 dark:border-indigo-900/40">
          {org.name.charAt(0).toUpperCase()}
        </div>
      )}
      <div>
        <p className="text-sm font-bold text-slate-800 dark:text-white leading-tight">{org.name}</p>
        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-400 border border-emerald-100 dark:border-emerald-900/30 mt-1">
          Active Shipment
        </span>
      </div>
    </div>
  ) : undefined;

  return (
    <AuthShell topLeft={orgBadge}>
      <div className="w-full max-w-4xl relative z-10">
        <TrackingResultsDialog
          asPage
          initialBookingId={bookingId}
          autoSearch
          onOrganizationLoaded={(o) =>
            setOrg(o ? { id: o.id, name: o.name, logoUrl: (o as { logoUrl?: string | null }).logoUrl ?? null } : null)
          }
        />
      </div>
    </AuthShell>
  );
}
