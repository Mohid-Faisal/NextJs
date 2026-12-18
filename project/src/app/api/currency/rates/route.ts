import { NextRequest, NextResponse } from "next/server";
import { fetchExchangeRates, SUPPORTED_CURRENCIES } from "@/lib/currency";

/**
 * GET /api/currency/rates?base=USD
 * Returns live automatic exchange rates (1-hour cached from open.er-api.com with safe fallbacks)
 * rebased to the requested currency code.
 */
export async function GET(req: NextRequest) {
  try {
    const baseParam = (req.nextUrl.searchParams.get("base") || "USD").toUpperCase().trim();
    const usdRates = await fetchExchangeRates();
    const baseRate = usdRates[baseParam] || 1;
    const effectiveBase = usdRates[baseParam] ? baseParam : "USD";

    const rates: Record<string, number> = {};
    for (const [code, usdVal] of Object.entries(usdRates)) {
      if (typeof usdVal === "number" && Number.isFinite(usdVal)) {
        rates[code] = Number((usdVal / baseRate).toFixed(6));
      }
    }

    return NextResponse.json(
      {
        success: true,
        base: effectiveBase,
        usdRates,
        rates,
        supportedCurrencies: SUPPORTED_CURRENCIES,
        updatedAt: new Date().toISOString(),
      },
      {
        headers: {
          "Cache-Control": "public, s-maxage=1800, stale-while-revalidate=3600",
        },
      }
    );
  } catch (error) {
    console.error("Error fetching currency rates:", error);
    return NextResponse.json(
      { success: false, error: "Failed to fetch exchange rates" },
      { status: 500 }
    );
  }
}
