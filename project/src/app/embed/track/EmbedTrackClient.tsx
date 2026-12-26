"use client";

import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import TrackingResultsDialog from "@/components/TrackingResultsDialog";

interface BrandedOrg {
  id: number;
  name: string;
  slug?: string;
  logoUrl?: string | null;
}

export default function EmbedTrackClient() {
  const searchParams = useSearchParams();
  const orgSlug = searchParams.get("org")?.trim() ?? "";
  const initialId =
    searchParams.get("bookingId")?.trim() ||
    searchParams.get("tracking")?.trim() ||
    "";
  const theme = searchParams.get("theme") === "dark" ? "dark" : "light";
  const hideHeaderParam = searchParams.get("hideHeader");
  const hideHeader = hideHeaderParam === "true" || hideHeaderParam === "1";

  const [org, setOrg] = useState<BrandedOrg | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!orgSlug) return;
    let cancelled = false;
    fetch(`/api/track?org=${encodeURIComponent(orgSlug)}&meta=true`)
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (!cancelled && json?.organization) {
          setOrg(json.organization as BrandedOrg);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [orgSlug]);

  useEffect(() => {
    if (typeof window === "undefined" || window.parent === window) return;
    const node = rootRef.current;
    if (!node || typeof ResizeObserver === "undefined") return;

    const sendHeight = () => {
      const height = Math.ceil(node.getBoundingClientRect().height);
      window.parent.postMessage({ type: "pss-track-resize", height }, "*");
    };

    sendHeight();
    const observer = new ResizeObserver(sendHeight);
    observer.observe(node);
    return () => observer.disconnect();
  }, [org]);

  const isDark = theme === "dark";

  return (
    <div className={isDark ? "dark" : ""}>
      <div
        ref={rootRef}
        className={`w-full min-h-screen px-4 sm:px-6 py-6 sm:py-8 ${
          isDark ? "bg-zinc-950 text-white" : "bg-white text-slate-900"
        }`}
      >
        <div className="max-w-4xl mx-auto">
          {!hideHeader && org && (
            <div className="flex items-center justify-center gap-3 mb-6">
              {org.logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={org.logoUrl}
                  alt={org.name}
                  className="h-10 w-auto max-w-[160px] object-contain"
                />
              ) : (
                <div className="h-10 w-10 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 border border-blue-100 dark:border-blue-900/50 flex items-center justify-center font-bold text-base">
                  {org.name.charAt(0).toUpperCase()}
                </div>
              )}
              <span className="text-base font-bold tracking-tight text-slate-800 dark:text-white">
                {org.name}
              </span>
            </div>
          )}

          <TrackingResultsDialog
            asPage
            embedded
            orgSlug={orgSlug || undefined}
            initialBookingId={initialId}
            autoSearch
            onOrganizationLoaded={(o) => {
              if (!o) {
                if (!orgSlug) setOrg(null);
                return;
              }
              const loaded = o as BrandedOrg;
              setOrg((prev) => ({
                id: loaded.id,
                name: loaded.name,
                slug: loaded.slug ?? prev?.slug,
                logoUrl: loaded.logoUrl ?? prev?.logoUrl ?? null,
              }));
            }}
          />
        </div>
      </div>
    </div>
  );
}
