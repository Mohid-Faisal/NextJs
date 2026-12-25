import { SUPPORTED_CURRENCIES, fetchExchangeRates, getCurrencyForCountry } from "@/lib/currency";

const DAY_MS = 24 * 60 * 60 * 1000;
const ZERO_DECIMAL_CURRENCIES = new Set(["BIF", "CLP", "DJF", "GNF", "JPY", "KMF", "KRW", "MGA", "PYG", "RWF", "UGX", "VND", "VUV", "XAF", "XOF", "XPF"]);
const IP_COUNTRY_CACHE = new Map<string, { code: string; expiresAt: number }>();

const TZ_COUNTRY_MAP: Record<string, string> = {
  "Asia/Karachi": "PK", "Asia/Dubai": "AE", "Asia/Riyadh": "SA", "Asia/Qatar": "QA", "Asia/Kuwait": "KW",
  "Asia/Bahrain": "BH", "Asia/Muscat": "OM", "Asia/Kolkata": "IN", "Asia/Calcutta": "IN", "Asia/Dhaka": "BD",
  "Asia/Colombo": "LK", "Asia/Singapore": "SG", "Asia/Shanghai": "CN", "Asia/Hong_Kong": "HK", "Asia/Tokyo": "JP",
  "Asia/Seoul": "KR", "Asia/Kuala_Lumpur": "MY", "Asia/Bangkok": "TH", "Asia/Manila": "PH", "Asia/Jakarta": "ID",
  "Europe/London": "GB", "Europe/Zurich": "CH", "Europe/Istanbul": "TR", "Africa/Cairo": "EG", "Africa/Johannesburg": "ZA",
};

export type LocalPricingContext = { countryCode: string; isPakistan: boolean; currency: string; pkrToLocalRate: number };
export type PlanLimitsForChecklist = { maxShipmentsPerMonth?: number; maxUsers?: number; maxBranches?: number; trialDays?: number };
export type SaasOrgLike = {
  id: number; name?: string | null; slug?: string | null; status?: string | null;
  subscriptionStatus?: string | null; createdAt?: string | Date | null;
  trialEndsAt?: string | Date | null; currentPeriodEnd?: string | Date | null;
  plan?: { name?: string | null; code?: string | null; trialDays?: number | null; features?: unknown } | null;
};

type HeaderGetter = { get(name: string): string | null };

export function parsePlanFeatures(raw: unknown): Record<string, unknown> {
  if (typeof raw === "string") {
    try { const p = JSON.parse(raw); return p && typeof p === "object" && !Array.isArray(p) ? p as Record<string, unknown> : {}; } catch { return {}; }
  }
  return raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
}

export function computePlanAmountPkr(plan: { priceMonthlyUsd: unknown; features: unknown }, billingCycle: string) {
  const isYearly = billingCycle === "yearly" || billingCycle === "annually";
  const features = parsePlanFeatures(plan.features);
  const disc = features.yearlyDiscountPercent !== undefined && Number.isFinite(Number(features.yearlyDiscountPercent)) ? Number(features.yearlyDiscountPercent) : 20;
  const monthlyPkr = Number(plan.priceMonthlyUsd) || 0;
  const annualPkr = features.annualPrice !== undefined && Number.isFinite(Number(features.annualPrice))
    ? Number(features.annualPrice)
    : monthlyPkr * 12 * (1 - disc / 100);
  return { amountPkr: Math.round((isYearly ? annualPkr : monthlyPkr) * 100) / 100, normalizedCycle: (isYearly ? "yearly" : "monthly") as "monthly" | "yearly", monthlyPkr, annualPkr };
}

function readHeaderCountry(headers: HeaderGetter): string | null {
  const raw = headers.get("x-vercel-ip-country") || headers.get("cf-ipcountry") || headers.get("x-country-code") || headers.get("x-geo-country") || "";
  const code = raw.toUpperCase().trim();
  return code && code !== "XX" && code !== "T1" ? code : null;
}

export const resolveVisitorCountry = (headers: HeaderGetter): string => readHeaderCountry(headers) ?? "PK";

function extractPublicIp(headers: HeaderGetter): string | null {
  const first = (headers.get("cf-connecting-ip") || headers.get("x-real-ip") || headers.get("x-forwarded-for") || "").split(",")[0]?.trim() || "";
  return !first || first === "::1" || /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|f[cd])/i.test(first) ? null : first;
}

export async function resolveVisitorCountryAsync(headers: HeaderGetter): Promise<string> {
  const headerCode = readHeaderCountry(headers);
  if (headerCode) return headerCode;
  const ip = extractPublicIp(headers);
  if (!ip) return "PK";

  const now = Date.now();
  const cached = IP_COUNTRY_CACHE.get(ip);
  if (cached && cached.expiresAt > now) return cached.code;

  const lookup = async (url: string, pick: (j: Record<string, unknown>) => unknown) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1500);
    try {
      const res = await fetch(url, { signal: controller.signal, cache: "no-store" });
      if (!res.ok) return null;
      const val = pick((await res.json()) as Record<string, unknown>);
      const code = typeof val === "string" ? val.toUpperCase().trim() : "";
      return code.length === 2 ? code : null;
    } catch { return null; } finally { clearTimeout(timer); }
  };

  const finalCode =
    (await lookup(`https://ipwho.is/${encodeURIComponent(ip)}?fields=success,country_code`, (j) => (j.success !== false ? j.country_code : undefined))) ||
    (await lookup(`https://api.country.is/${encodeURIComponent(ip)}`, (j) => j.country)) ||
    "PK";
  if (IP_COUNTRY_CACHE.size > 5000) IP_COUNTRY_CACHE.clear();
  IP_COUNTRY_CACHE.set(ip, { code: finalCode, expiresAt: now + DAY_MS });
  return finalCode;
}

export function getCountryForTimezone(timeZone?: string | null): string | null {
  const tz = (timeZone || "").trim();
  if (!tz) return null;
  if (TZ_COUNTRY_MAP[tz]) return TZ_COUNTRY_MAP[tz];
  if (/^America\/(Toronto|Vancouver|Montreal)/.test(tz)) return "CA";
  if (tz.startsWith("America/Mexico")) return "MX";
  if (tz.startsWith("America/Sao_Paulo")) return "BR";
  if (tz.startsWith("America/")) return "US";
  if (tz.startsWith("Australia/")) return "AU";
  if (tz.startsWith("Pacific/Auckland")) return "NZ";
  if (tz.startsWith("Europe/")) return "DE";
  return null;
}

async function buildPricingContext(countryCode: string, currency: string): Promise<LocalPricingContext> {
  if (currency === "PKR") return { countryCode, isPakistan: true, currency: "PKR", pkrToLocalRate: 1.0 };
  const rates = await fetchExchangeRates();
  return { countryCode, isPakistan: false, currency, pkrToLocalRate: ((rates[currency] || 1) / (rates.PKR || 278.0)) * 1.1 };
}

export const getLocalPricingContextForCurrency = (currencyCode: string) => {
  const currency = (currencyCode || "PKR").toUpperCase().trim();
  return buildPricingContext(currency === "PKR" ? "PK" : currency === "USD" ? "US" : currency, currency);
};

export const getLocalPricingContext = (countryCode: string) => {
  const code = (countryCode || "PK").toUpperCase().trim();
  return buildPricingContext(code, code === "PK" ? "PKR" : getCurrencyForCountry(code));
};

export function formatPlanPrice(amount: number, currency: string): string {
  const code = (currency || "PKR").toUpperCase().trim();
  const symbol = SUPPORTED_CURRENCIES.find((c) => c.code === code)?.symbol;
  const formatted = amount > 0 && amount < 10 && !ZERO_DECIMAL_CURRENCIES.has(code)
    ? amount.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    : Math.round(amount).toLocaleString("en-US");
  if (code === "PKR") return `PKR ${formatted}`;
  return symbol && symbol !== code ? `${symbol}${formatted}` : `${code} ${formatted}`;
}

export function toStripeUnitAmount(amount: number, currency: string): number {
  const code = (currency || "USD").toUpperCase().trim();
  return ZERO_DECIMAL_CURRENCIES.has(code) ? Math.max(1, Math.round(amount)) : Math.max(50, Math.round(amount * 100));
}

export function syncPlanFeaturesList(rawList: unknown, opts: PlanLimitsForChecklist): string[] {
  if (!Array.isArray(rawList)) return [];
  const valid = (n?: number): n is number => typeof n === "number" && Number.isFinite(n) && n > 0;
  return rawList.map((i) => String(i).trim()).filter(Boolean).map((line) => {
    if (valid(opts.maxShipmentsPerMonth) && /^\s*(up\s+to\s+)?\d[\d,]*\s+shipments?\b/i.test(line)) {
      return `${opts.maxShipmentsPerMonth} Shipments${line.match(/shipments?(.*)$/i)?.[1] ?? "/month"}`;
    }
    if (valid(opts.maxUsers) && /^\s*(up\s+to\s+)?\d[\d,]*\s+users?(\s+limit)?\s*$/i.test(line)) {
      return `${opts.maxUsers} ${opts.maxUsers === 1 ? "User" : "Users"}${/\blimit\b/i.test(line) ? " limit" : ""}`;
    }
    if (valid(opts.maxBranches) && /^\s*(up\s+to\s+)?\d[\d,]*\s+branch(es)?(\s+limit)?\s*$/i.test(line)) {
      return `${opts.maxBranches} ${opts.maxBranches === 1 ? "Branch" : "Branches"}${/\blimit\b/i.test(line) ? " limit" : ""}`;
    }
    if (valid(opts.trialDays) && /^\s*\d+\s*[- ]?\s*days?\s+(free\s+trial|access)\s*$/i.test(line)) {
      const tail = (line.match(/days?\s+(free\s+trial|access)\s*$/i)?.[1] ?? "Free Trial").replace(/\b\w/g, (c) => c.toUpperCase());
      return `${opts.trialDays} Days ${tail}`;
    }
    return line;
  });
}

export const isDemoOrg = (org: SaasOrgLike) =>
  org.id === 1 || org.slug === "pss-demo" || Boolean(org.name?.toLowerCase().includes("demo"));

export const isTrialOrg = (org: SaasOrgLike) =>
  org.status === "trial" || org.subscriptionStatus === "trialing" || Boolean(org.plan?.name?.toLowerCase().includes("trial"));

export function resolvePlanTrialDays(
  plan?: { code?: string | null; name?: string | null; trialDays?: number | null; features?: unknown } | null,
  fallback = 7
): number {
  if (typeof plan?.trialDays === "number" && Number.isFinite(plan.trialDays) && plan.trialDays > 0) return Math.round(plan.trialDays);
  const raw = Number(parsePlanFeatures(plan?.features).trialDays);
  return Number.isFinite(raw) && raw > 0 ? Math.round(raw) : fallback;
}

export function getEffectiveExpiry(org: SaasOrgLike): Date | null {
  const trialOrg = isTrialOrg(org);
  const raw = trialOrg ? (org.trialEndsAt ?? org.currentPeriodEnd) : (org.currentPeriodEnd ?? org.trialEndsAt);
  if (!raw) return null;
  const date = raw instanceof Date ? raw : new Date(raw);
  if (isNaN(date.getTime())) return null;
  if (trialOrg && org.createdAt) {
    const created = org.createdAt instanceof Date ? org.createdAt : new Date(org.createdAt);
    if (!isNaN(created.getTime())) {
      const trialDays = resolvePlanTrialDays(org.plan, 7);
      const diffDays = (date.getTime() - created.getTime()) / DAY_MS;
      if (trialDays === 7 && diffDays >= 13.5 && diffDays <= 14.5) return new Date(created.getTime() + trialDays * DAY_MS);
    }
  }
  return date;
}

export function isTrialExpired(org: SaasOrgLike, nowMs = Date.now()): boolean {
  if (isDemoOrg(org) || org.status === "suspended" || !isTrialOrg(org)) return false;
  const expiry = getEffectiveExpiry(org);
  return expiry !== null && expiry.getTime() < nowMs;
}

export function isExpiringSoon(org: SaasOrgLike, days = 7, nowMs = Date.now()): boolean {
  if (isDemoOrg(org) || org.status === "suspended") return false;
  const isLive = org.status === "active" || org.status === "trial" || org.subscriptionStatus === "active" || org.subscriptionStatus === "trialing";
  if (!isLive) return false;
  const expiry = getEffectiveExpiry(org);
  if (!expiry) return false;
  const ms = expiry.getTime();
  return ms >= nowMs && ms <= nowMs + days * DAY_MS;
}
