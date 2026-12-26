import { Suspense } from "react";
import type { Metadata } from "next";
import EmbedTrackClient from "./EmbedTrackClient";

export const metadata: Metadata = {
  title: "Track Shipment",
  robots: { index: false, follow: false },
};

export default function EmbedTrackPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-white dark:bg-zinc-950 p-6">
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Loading shipment tracker...
          </p>
        </div>
      }
    >
      <EmbedTrackClient />
    </Suspense>
  );
}
