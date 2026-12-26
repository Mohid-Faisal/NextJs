import { NextResponse } from "next/server";
import { createHandler, ok } from "@/lib/api/handler";
import { getDefaultUsdRates, type ExchangeRateSnapshot } from "@/lib/marketplace/currency";
import { SUPPORTED_CURRENCIES } from "@/lib/marketplace/types";

const CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const CACHE_HEADERS = { "Cache-Control": "public, max-age=300, s-maxage=1800, stale-while-revalidate=3600" };
let cachedRates: { data: ExchangeRateSnapshot; expiresAt: number } | null = null;

export const GET = createHandler({ auth: "none" }, async () => {
  if (cachedRates && cachedRates.expiresAt > Date.now()) {
    return NextResponse.json(cachedRates.data, { headers: CACHE_HEADERS });
  }

  const fallback = getDefaultUsdRates();
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);
    const res = await fetch("https://open.er-api.com/v6/latest/USD", {
      signal: controller.signal,
      cache: "no-store",
    });
    clearTimeout(timer);

    if (res.ok) {
      const json = (await res.json()) as { result?: string; rates?: Record<string, number> };
      if (json.result === "success" && json.rates) {
        const rates: Record<string, number> = { ...fallback };
        for (const code of SUPPORTED_CURRENCIES) {
          const val = json.rates[code];
          if (typeof val === "number" && val > 0) rates[code] = val;
        }
        const snapshot: ExchangeRateSnapshot = {
          base: "USD",
          rates,
          source: "live",
          updatedAt: new Date().toISOString(),
        };
        cachedRates = { data: snapshot, expiresAt: Date.now() + CACHE_TTL_MS };
        return NextResponse.json(snapshot, { headers: CACHE_HEADERS });
      }
    }
  } catch {
    // fallback below
  }

  return ok<ExchangeRateSnapshot>({
    base: "USD",
    rates: fallback,
    source: "fallback",
    updatedAt: new Date().toISOString(),
  });
});
