export interface RemoteAreaRow {
  id: number;
  organizationId: number;
  company: string;
  country: string;
  iataCode: string;
  low: string;
  high: string;
  city: string | null;
  filename: string | null;
  uploadedAt: Date | string;
}

export type RemoteAreaEntryType = "postal_range" | "single_postal" | "city_only" | "combined";

export function classifyEntryType(area: {
  low?: string | null;
  high?: string | null;
  city?: string | null;
}): RemoteAreaEntryType {
  const low = String(area.low ?? "").trim();
  const high = String(area.high ?? "").trim();
  const city = String(area.city ?? "").trim();

  const hasPostal = Boolean((low && low !== "0") || (high && high !== "0"));
  const hasCity = Boolean(city && city.toLowerCase() !== "null");

  if (hasPostal && hasCity) return "combined";
  if (hasCity) return "city_only";
  if (low && high && low !== high) return "postal_range";
  return "single_postal";
}

export function entryTypeLabel(type: RemoteAreaEntryType): string {
  switch (type) {
    case "postal_range":
      return "Postal Range";
    case "single_postal":
      return "Single Postal";
    case "city_only":
      return "City Rule";
    case "combined":
      return "Postal + City";
  }
}

export function normalizePostal(val: string | null | undefined): string {
  return String(val ?? "")
    .trim()
    .toUpperCase()
    .replace(/\s+/g, " ");
}

/**
 * Checks whether a given postal/ZIP code falls inside a RemoteArea row's [low, high] range.
 * Handles numeric ranges (e.g. 1000..1999), exact codes, and alphanumeric/Canadian prefixes.
 */
export function isPostalMatch(
  area: { low?: string | null; high?: string | null },
  zipInput: string
): boolean {
  const q = normalizePostal(zipInput);
  if (!q) return false;

  const lowStr = normalizePostal(area.low);
  const highStr = normalizePostal(area.high);
  if ((!lowStr || lowStr === "0") && (!highStr || highStr === "0")) return false;

  // Exact match
  if (q === lowStr || q === highStr) return true;

  // Numeric range match when all relevant values are numeric (ignoring leading zeros)
  const isPureNumeric = (s: string) => /^\d+(\.\d+)?$/.test(s);
  if (isPureNumeric(q)) {
    const qNum = Number(q);
    const lowNum = isPureNumeric(lowStr) ? Number(lowStr) : NaN;
    const highNum = isPureNumeric(highStr) ? Number(highStr) : NaN;
    if (!Number.isNaN(lowNum) && !Number.isNaN(highNum)) {
      const min = Math.min(lowNum, highNum);
      const max = Math.max(lowNum, highNum);
      if (qNum >= min && qNum <= max) return true;
    } else if (!Number.isNaN(lowNum) && qNum === lowNum) {
      return true;
    } else if (!Number.isNaN(highNum) && qNum === highNum) {
      return true;
    }
  }

  // Lexicographical range check for same-length alphanumeric postal codes (e.g. A0A 1A0 - A0A 2Z9)
  const qCompact = q.replace(/\s+/g, "");
  const lowCompact = lowStr.replace(/\s+/g, "");
  const highCompact = highStr.replace(/\s+/g, "");
  if (
    lowCompact &&
    highCompact &&
    lowCompact.length === highCompact.length &&
    qCompact.length === lowCompact.length &&
    qCompact >= lowCompact &&
    qCompact <= highCompact
  ) {
    return true;
  }

  // Fallback substring check for partial code queries (>= 3 chars)
  if (qCompact.length >= 3) {
    if (lowCompact && lowCompact !== "0" && lowCompact.includes(qCompact)) return true;
    if (highCompact && highCompact !== "0" && highCompact.includes(qCompact)) return true;
  }

  return false;
}

export function isCityMatch(
  area: { city?: string | null },
  cityInput: string
): boolean {
  const q = String(cityInput ?? "").trim().toLowerCase();
  if (!q) return false;
  const areaCity = String(area.city ?? "").trim().toLowerCase();
  if (!areaCity || areaCity === "null") return false;
  return areaCity === q || areaCity.includes(q) || q.includes(areaCity);
}

export function escapeCsvCell(value: unknown): string {
  const str = String(value ?? "");
  return `"${str.replace(/"/g, '""')}"`;
}

export interface RemoteAreaRuleInput {
  company: string;
  country: string;
  iataCode?: string;
  low?: string;
  high?: string;
  city?: string | null;
}

export function validateRemoteAreaInput(input: Partial<RemoteAreaRuleInput>): {
  valid: boolean;
  error?: string;
  normalized?: {
    company: string;
    country: string;
    iataCode: string;
    low: string;
    high: string;
    city: string | null;
  };
} {
  const company = String(input.company ?? "").trim();
  const country = String(input.country ?? "").trim();
  const iataCode = String(input.iataCode ?? "").trim().toUpperCase() || country.slice(0, 3).toUpperCase();
  const low = String(input.low ?? "").trim();
  const high = String(input.high ?? "").trim();
  const rawCity = String(input.city ?? "").trim();
  const city = rawCity && rawCity.toLowerCase() !== "null" ? rawCity : null;

  if (!company) return { valid: false, error: "Carrier / company name is required." };
  if (!country) return { valid: false, error: "Country is required." };

  const hasLowHigh = Boolean((low && low !== "0") || (high && high !== "0"));
  if (!hasLowHigh && !city) {
    return {
      valid: false,
      error: "Provide either a postal code range (Low / High) or a City name.",
    };
  }

  return {
    valid: true,
    normalized: {
      company,
      country,
      iataCode,
      low: hasLowHigh ? low || high || "0" : "0",
      high: hasLowHigh ? high || low || "0" : "0",
      city,
    },
  };
}

export function getCarrierLogo(company: string): string | null {
  const u = (company || "").toUpperCase();
  if (u.includes("DHL")) return "/logo/DHL.png";
  if (u.includes("FEDEX")) return "/logo/FedEx.png";
  if (u.includes("UPS")) return "/logo/UPS.png";
  if (u.includes("ARAMEX")) return "/logo/Aramex.png";
  if (u.includes("DPD")) return "/logo/DPD.png";
  if (u.includes("SKYNET")) return "/logo/Skynet.png";
  if (u.includes("PARCELFORCE")) return "/logo/Parcelforce.png";
  return null;
}

export function round1(n: number): number {
  return Math.round((Number.isFinite(n) ? n : 0) * 10) / 10;
}

const COUNTRY_ALIAS_GROUPS: Record<string, string[]> = {
  US: ["US", "USA", "U.S.", "U.S.A.", "United States", "United States of America"],
  GB: ["GB", "UK", "U.K.", "United Kingdom", "Great Britain", "England"],
  AE: ["AE", "UAE", "U.A.E.", "United Arab Emirates"],
  KR: ["KR", "South Korea", "Korea, Republic of", "Republic of Korea"],
  RU: ["RU", "Russia", "Russian Federation"],
  NL: ["NL", "Netherlands", "Holland"],
  TR: ["TR", "Turkey", "Türkiye", "Turkiye"],
};

/** Returns deduplicated country code/name aliases for remote area lookups. */
export function getCountrySearchAliases(countryCode: string, countryName: string): string[] {
  const code = String(countryCode ?? "").trim();
  const name = String(countryName ?? "").trim();
  const codeUpper = code.toUpperCase();
  const out: string[] = [];
  const seen = new Set<string>();

  const push = (val: string) => {
    const t = val.trim();
    if (!t) return;
    const key = t.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    out.push(t);
  };

  push(code);
  push(name);
  for (const alias of COUNTRY_ALIAS_GROUPS[codeUpper] ?? []) {
    push(alias);
  }
  return out;
}
