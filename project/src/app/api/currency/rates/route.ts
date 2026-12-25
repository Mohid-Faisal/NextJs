import { NextResponse } from "next/server";
import { createHandler } from "@/lib/api/handler";
import { fetchExchangeRates, SUPPORTED_CURRENCIES } from "@/lib/currency";

export const GET = createHandler(
  { auth: "none", errorMessage: "Failed to fetch exchange rates" },
  async ({ searchParams }) => {
    const baseParam = (searchParams.get("base") || "USD").toUpperCase().trim();
    const usdRates = await fetchExchangeRates();
    const baseRate = usdRates[baseParam] || 1;
    const base = usdRates[baseParam] ? baseParam : "USD";

    const rates: Record<string, number> = {};
    for (const [code, usdVal] of Object.entries(usdRates)) {
      if (typeof usdVal === "number" && Number.isFinite(usdVal)) {
        rates[code] = Number((usdVal / baseRate).toFixed(6));
      }
    }

    return NextResponse.json(
      { success: true, base, usdRates, rates, supportedCurrencies: SUPPORTED_CURRENCIES, updatedAt: new Date().toISOString() },
      { headers: { "Cache-Control": "public, s-maxage=1800, stale-while-revalidate=3600" } }
    );
  }
);
