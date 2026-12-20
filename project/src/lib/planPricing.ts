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
    headers.get("x-geo-country") ||
    "";
  const normalized = raw.toUpperCase().trim();
  if (normalized && normalized !== "XX" && normalized !== "T1") {
    return normalized;
  }
  return "PK";
}

const IP_COUNTRY_CACHE = new Map<string, { code: string; expiresAt: number }>();
const IP_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

function extractClientIp(headers: { get(name: string): string | null }): string | null {
  const raw =
    headers.get("cf-connecting-ip") ||
    headers.get("x-real-ip") ||
    headers.get("x-forwarded-for") ||
    "";
  const first = raw.split(",")[0]?.trim() || "";
  if (!first) return null;
  // Ignore loopback and private RFC1918/ULA addresses
  if (
    first === "::1" ||
    first.startsWith("127.") ||
    first.startsWith("10.") ||
    first.startsWith("192.168.") ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(first) ||
    first.toLowerCase().startsWith("fc") ||
    first.toLowerCase().startsWith("fd")
  ) {
    return null;
  }
  return first;
}

/**
 * Async visitor country resolver: checks CDN/proxy country headers first,
 * then falls back to cached GeoIP lookup of the client IP (for VPS/Hostinger
 * deployments where x-vercel-ip-country / cf-ipcountry are not injected).
 */
export async function resolveVisitorCountryAsync(headers: {
  get(name: string): string | null;
}): Promise<string> {
  const headerRaw =
    headers.get("x-vercel-ip-country") ||
    headers.get("cf-ipcountry") ||
    headers.get("x-country-code") ||
    headers.get("x-geo-country") ||
    "";
  const headerCode = headerRaw.toUpperCase().trim();
  if (headerCode && headerCode !== "XX" && headerCode !== "T1") {
    return headerCode;
  }

  const ip = extractClientIp(headers);
  if (!ip) return "PK";

  const now = Date.now();
  const cached = IP_COUNTRY_CACHE.get(ip);
  if (cached && cached.expiresAt > now) {
    return cached.code;
  }

  const lookupCountry = async (url: string, pick: (json: any) => string | undefined) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1500);
    try {
      const res = await fetch(url, { signal: controller.signal, cache: "no-store" });
      if (!res.ok) return null;
      const json = await res.json();
      const code = pick(json)?.toUpperCase().trim();
      return code && code.length === 2 ? code : null;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  };

  const detected =
    (await lookupCountry(
      `https://ipwho.is/${encodeURIComponent(ip)}?fields=success,country_code`,
      (j) => (j?.success !== false ? j?.country_code : undefined)
    )) ||
    (await lookupCountry(
      `https://api.country.is/${encodeURIComponent(ip)}`,
      (j) => j?.country
    ));

  const finalCode = detected || "PK";
  if (IP_COUNTRY_CACHE.size > 5000) {
    IP_COUNTRY_CACHE.clear();
  }
  IP_COUNTRY_CACHE.set(ip, { code: finalCode, expiresAt: now + IP_CACHE_TTL_MS });
  return finalCode;
}

/**
 * Best-effort IANA timezone -> ISO 3166-1 alpha-2 country code fallback
 * when the server cannot see proxy geolocation headers.
 */
export function getCountryForTimezone(timeZone?: string | null): string | null {
  const tz = (timeZone || "").trim();
  if (!tz) return null;
  const exact: Record<string, string> = {
    "Asia/Karachi": "PK",
    "Asia/Dubai": "AE",
    "Asia/Riyadh": "SA",
    "Asia/Qatar": "QA",
    "Asia/Kuwait": "KW",
    "Asia/Bahrain": "BH",
    "Asia/Muscat": "OM",
    "Asia/Kolkata": "IN",
    "Asia/Calcutta": "IN",
    "Asia/Dhaka": "BD",
    "Asia/Colombo": "LK",
    "Asia/Singapore": "SG",
    "Asia/Shanghai": "CN",
    "Asia/Hong_Kong": "HK",
    "Asia/Tokyo": "JP",
    "Asia/Seoul": "KR",
    "Asia/Kuala_Lumpur": "MY",
    "Asia/Bangkok": "TH",
    "Asia/Manila": "PH",
    "Asia/Jakarta": "ID",
    "Europe/London": "GB",
    "Europe/Zurich": "CH",
    "Europe/Istanbul": "TR",
    "Africa/Cairo": "EG",
    "Africa/Johannesburg": "ZA",
  };
  if (exact[tz]) return exact[tz];
  if (tz.startsWith("America/Toronto") || tz.startsWith("America/Vancouver") || tz.startsWith("America/Montreal")) return "CA";
  if (tz.startsWith("America/Mexico")) return "MX";
  if (tz.startsWith("America/Sao_Paulo")) return "BR";
  if (tz.startsWith("America/")) return "US";
  if (tz.startsWith("Australia/")) return "AU";
  if (tz.startsWith("Pacific/Auckland")) return "NZ";
  if (tz.startsWith("Europe/")) return "DE"; // Eurozone EUR
  return null;
}

export async function getLocalPricingContextForCurrency(
  currencyCode: string
): Promise<LocalPricingContext> {
  const currency = (currencyCode || "PKR").toUpperCase().trim();
  if (currency === "PKR") {
    return {
      countryCode: "PK",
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
    countryCode: currency === "USD" ? "US" : currency,
    isPakistan: false,
    currency,
    pkrToLocalRate,
  };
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
