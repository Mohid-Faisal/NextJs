import { NextResponse } from "next/server";
import { createHandler } from "@/lib/api/handler";
import { fetchExchangeRates, SUPPORTED_CURRENCIES } from "@/lib/currency";

const RATES_CACHE_TTL_MS = 10 * 60 * 1000;
let cachedUsd: { usdRates: Record<string, number>; updatedAt: string; expiresAt: number } | null = null;
let inflightUsd: Promise<{ usdRates: Record<string, number>; updatedAt: string; expiresAt: number }> | null = null;
const cachedByBase = new Map<string, { payload: Record<string, unknown>; expiresAt: number }>();

async function getCachedUsdRates() {
  if (cachedUsd && cachedUsd.expiresAt > Date.now()) return cachedUsd;
  if (inflightUsd) return inflightUsd;

  inflightUsd = fetchExchangeRates()
    .then((usdRates) => {
      const entry = { usdRates, updatedAt: new Date().toISOString(), expiresAt: Date.now() + RATES_CACHE_TTL_MS };
      cachedUsd = entry;
      cachedByBase.clear();
      return entry;
    })
    .finally(() => {
      inflightUsd = null;
    });
  return inflightUsd;
}

export const GET = createHandler(
  { auth: "none", errorMessage: "Failed to fetch exchange rates" },
  async ({ searchParams }) => {
    const baseParam = (searchParams.get("base") || "USD").toUpperCase().trim();
    const { usdRates, updatedAt, expiresAt } = await getCachedUsdRates();
    const base = usdRates[baseParam] ? baseParam : "USD";

    const cachedBase = cachedByBase.get(base);
    if (cachedBase && cachedBase.expiresAt > Date.now()) {
      return NextResponse.json(cachedBase.payload, {
        headers: { "Cache-Control": "public, max-age=600, s-maxage=1800, stale-while-revalidate=3600" },
      });
    }

    const baseRate = usdRates[base] || 1;
    const rates: Record<string, number> = {};
    for (const [code, usdVal] of Object.entries(usdRates)) {
      if (typeof usdVal === "number" && Number.isFinite(usdVal)) {
        rates[code] = Number((usdVal / baseRate).toFixed(6));
      }
    }

    const payload = { success: true, base, usdRates, rates, supportedCurrencies: SUPPORTED_CURRENCIES, updatedAt };
    if (cachedByBase.size > 100) cachedByBase.clear();
    cachedByBase.set(base, { payload, expiresAt });

    return NextResponse.json(payload, {
      headers: { "Cache-Control": "public, max-age=600, s-maxage=1800, stale-while-revalidate=3600" },
    });
  }
);
