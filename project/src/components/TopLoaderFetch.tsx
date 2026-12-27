"use client";

import { useEffect } from "react";
import { startProgress, stopProgress } from "@/lib/toploader";

const BACKGROUND_SKIP_PATHS = [
  "/api/user-activity",
  "/api/notifications",
  "/api/marketplace/notifications",
  "/api/accounts/health?summary=true",
  "/api/saas/pending-approvals",
  "/api/saas/alerts",
  "/api/public-tools",
  "/api/currency/rates",
  "/api/auth/session",
  "/api/org/current",
  "/api/settings/custom?key=settings_role_permissions",
];

function hasPrefetchHeader(headers: HeadersInit | undefined): boolean {
  if (!headers) return false;

  const isSkipKeyValue = (key: string, value: string): boolean => {
    const k = key.toLowerCase();
    const v = value.toLowerCase();
    if (k === "purpose" && v === "prefetch") return true;
    if (k === "x-middleware-preflight" && v === "1") return true;
    if ((k === "next-router-prefetch" || k === "next-router-segment-prefetch") && v.length > 0) {
      return true;
    }
    return false;
  };

  if (headers instanceof Headers) {
    let found = false;
    headers.forEach((value, key) => {
      if (isSkipKeyValue(key, value)) found = true;
    });
    return found;
  }

  if (Array.isArray(headers)) {
    return headers.some(([k, v]) => isSkipKeyValue(String(k), String(v)));
  }

  if (typeof headers === "object") {
    return Object.entries(headers).some(([k, v]) => v != null && isSkipKeyValue(k, String(v)));
  }

  return false;
}

function getRequestUrl(input: RequestInfo | URL): string {
  if (typeof input === "string") return input;
  if (input instanceof URL) return input.href;
  if (input && typeof input === "object" && "url" in input) {
    return String((input as { url?: unknown }).url ?? "");
  }
  return "";
}

/**
 * Patches global `fetch` once so user/page API requests automatically drive the
 * top progress bar without double-wrapping under React Strict Mode or flashing
 * on Next.js prefetches and background polling endpoints.
 */
export default function TopLoaderFetch() {
  useEffect(() => {
    const w = window as Window & { __pssTopLoaderWrapped?: boolean };
    if (w.__pssTopLoaderWrapped) return;
    w.__pssTopLoaderWrapped = true;

    const originalFetch = window.fetch.bind(window);

    window.fetch = async (...args: Parameters<typeof fetch>) => {
      const url = getRequestUrl(args[0]);
      const options = args[1];
      const reqHeaders =
        options?.headers ??
        (args[0] && typeof args[0] === "object" && "headers" in args[0]
          ? (args[0] as Request).headers
          : undefined);

      const isPrefetch = hasPrefetchHeader(reqHeaders);
      const isNextAsset = url.includes("/_next/") || url.includes("hot-update");
      const isBackground = BACKGROUND_SKIP_PATHS.some((p) => url.includes(p));

      if (isPrefetch || isNextAsset || isBackground) {
        return originalFetch(...args);
      }

      startProgress();
      try {
        return await originalFetch(...args);
      } finally {
        stopProgress();
      }
    };

    return () => {
      window.fetch = originalFetch;
      w.__pssTopLoaderWrapped = false;
    };
  }, []);

  return null;
}
