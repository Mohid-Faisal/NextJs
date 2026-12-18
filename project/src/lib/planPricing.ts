import {
  SUPPORTED_CURRENCIES,
  fetchExchangeRates,
  getCurrencyForCountry,
} from "@/lib/currency";

/**
 * Currencies that Stripe treats as zero-decimal (amount passed directly
 * without multiplying by 100).
 */
const ZERO_DECIMAL_CURRENCIES = new Set([
  "BIF", "CLP", "DJF", "GNF", "JPY", "KMF", "KRW", "MGA",
  "PYG", "RWF", "UGX", "VND", "VUV", "XAF", "XOF", "XPF",
]);

/**
 * Resolve visitor ISO 3166-1 alpha-2 country code from request headers.
 * Defaults to "PK" when no geolocation header is present.
 */
export function resolveVisitorCountry(headers: { get(name: string): string | null }): string {
  const raw =
    headers.get("x-vercel-ip-country") ||
    headers.get("cf-ipcountry") ||
    headers.get("x-country-code") ||
    "PK";
  return raw.toUpperCase().trim() || "PK";
}

export type LocalPricingContext = {
  countryCode: string;
  isPakistan: boolean;
  currency: string;
  pkrToLocalRate: number;
};

/**
 * Compute the PKR-to-local conversion multiplier for a visitor country.
 * Base plan prices in the database are stored in PKR.
 * Visitors outside Pakistan see prices converted to their local currency
 * using live exchange rates (+10% international gateway/FX buffer).
 */
export async function getLocalPricingContext(
  countryCode: string
): Promise<LocalPricingContext> {
  const code = (countryCode || "PK").toUpperCase().trim();
  const isPakistan = code === "PK";
  const currency = isPakistan ? "PKR" : getCurrencyForCountry(code);

  if (isPakistan || currency === "PKR") {
    return {
      countryCode: code,
      isPakistan: true,
      currency: "PKR",
      pkrToLocalRate: 1.0,
    };
  }

  const rates = await fetchExchangeRates();
  const rate = rates[currency] || 1;
  const pkrRate = rates["PKR"] || 278.0;
  const pkrToLocalRate = (rate / pkrRate) * 1.1;

  return {
    countryCode: code,
    isPakistan: false,
    currency,
    pkrToLocalRate,
  };
}

/**
 * Format a converted plan price with the appropriate currency symbol/code.
 */
export function formatPlanPrice(amount: number, currency: string): string {
  const code = (currency || "PKR").toUpperCase().trim();
  const meta = SUPPORTED_CURRENCIES.find((c) => c.code === code);
  const symbol = meta?.symbol;

  // For high-value currencies or whole-number amounts >= 10, round to integer
  // for clean SaaS pricing cards; keep 2 decimals for small-unit currencies (< 10).
  const isSmallUnit = amount > 0 && amount < 10 && !ZERO_DECIMAL_CURRENCIES.has(code);
  const formattedNumber = isSmallUnit
    ? amount.toLocaleString("en-US", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })
    : Math.round(amount).toLocaleString("en-US");

  if (code === "PKR") return `PKR ${formattedNumber}`;
  if (symbol && symbol !== code) {
    return `${symbol}${formattedNumber}`;
  }
  return `${code} ${formattedNumber}`;
}

/**
 * Convert a decimal amount in `currency` to Stripe's smallest currency unit.
 */
export function toStripeUnitAmount(amount: number, currency: string): number {
  const code = (currency || "USD").toUpperCase().trim();
  if (ZERO_DECIMAL_CURRENCIES.has(code)) {
    return Math.max(1, Math.round(amount));
  }
  return Math.max(50, Math.round(amount * 100));
}
