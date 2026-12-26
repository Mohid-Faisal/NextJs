import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";
import { Country, State } from "country-state-city";
import { isValid, parse } from "date-fns";
import { enUS } from "date-fns/locale";

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

/** Convert Prisma Decimal / numeric input to a finite JS number. */
export function money(value: unknown): number {
  if (value == null || value === "") return 0;
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;
  if (
    typeof value === "object" &&
    value !== null &&
    "toNumber" in value &&
    typeof (value as { toNumber: () => number }).toNumber === "function"
  ) {
    const n = (value as { toNumber: () => number }).toNumber();
    return Number.isFinite(n) ? n : 0;
  }
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

export const MAX_LIST_PAGE_SIZE = 2000;

/** Parse `page`/`limit` query params. `limit=all` is capped, never unbounded. */
export function parseListPaging(
  searchParams: { get: (key: string) => string | null },
  defaultLimit = 10,
  max = MAX_LIST_PAGE_SIZE
): { take: number; skip: number; page: number } {
  const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10) || 1);
  const raw = searchParams.get("limit");
  let take = defaultLimit;
  if (raw && (raw.toLowerCase() === "all" || raw.toLowerCase() === "none")) {
    take = max;
  } else if (raw) {
    take = parseInt(raw, 10);
    if (!Number.isFinite(take) || take < 1) take = defaultLimit;
    take = Math.min(max, take);
  }
  return { page, take, skip: (page - 1) * take };
}

export function escapeHtml(s: string | number | null | undefined): string {
  if (s == null) return "";
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const CURRENCY_SYMBOLS: Record<string, string> = {
  PKR: "Rs ",
  USD: "$",
  EUR: "€",
  GBP: "£",
  AED: "AED ",
  SAR: "SAR ",
  CAD: "CA$",
  AUD: "A$",
  INR: "₹",
};

export function formatMoney(
  n: number,
  opts: { currency?: string; decimals?: number; showSymbol?: boolean } = {}
): string {
  const value = Number.isFinite(n) ? n : 0;
  const decimals = opts.decimals ?? 2;
  const showSymbol = opts.showSymbol ?? Boolean(opts.currency);
  const sign = value < 0 ? "-" : "";
  const abs = Math.abs(value).toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  if (!showSymbol) return `${sign}${abs}`;
  const code = (opts.currency || "PKR").toUpperCase();
  const prefix = CURRENCY_SYMBOLS[code] ?? `${code} `;
  return `${sign}${prefix}${abs}`;
}

export function formatCompact(n: number): string {
  const value = Number.isFinite(n) ? n : 0;
  const abs = Math.abs(value);
  const sign = value < 0 ? "-" : "";
  if (abs >= 1_000_000_000) return `${sign}${round2(abs / 1_000_000_000)}B`;
  if (abs >= 1_000_000) return `${sign}${round2(abs / 1_000_000)}M`;
  if (abs >= 1_000) return `${sign}${round2(abs / 1_000)}K`;
  return `${sign}${round2(abs)}`;
}

function toValidDate(d: string | Date | null | undefined): Date | null {
  if (!d) return null;
  const dt = d instanceof Date ? d : new Date(d);
  return Number.isNaN(dt.getTime()) ? null : dt;
}

export function formatDisplayDate(d: string | Date | null | undefined): string {
  const dt = toValidDate(d);
  if (!dt) return "-";
  return dt.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export function formatDateShort(d: string | Date | null | undefined): string {
  const dt = toValidDate(d);
  if (!dt) return "-";
  return dt.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "2-digit",
    year: "2-digit",
  });
}

export function getInitials(name: string): string {
  const parts = (name || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function getStatusBadgeClass(status: string): string {
  const s = (status || "").trim().toLowerCase();
  if (
    s === "delivered" ||
    s === "paid" ||
    s === "active" ||
    s === "approved" ||
    s === "completed" ||
    s === "awarded" ||
    s === "verified" ||
    s === "income"
  ) {
    return "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800";
  }
  if (
    s === "in transit" ||
    s === "in_transit" ||
    s === "shipped" ||
    s === "dispatched" ||
    s === "out for delivery" ||
    s === "picked up" ||
    s === "quoted" ||
    s === "open" ||
    s === "trial" ||
    s === "trialing" ||
    s === "transfer"
  ) {
    return "bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300 border-blue-200 dark:border-blue-800";
  }
  if (
    s === "pending" ||
    s === "pending cost" ||
    s === "partial" ||
    s === "partially paid" ||
    s === "processing" ||
    s === "on hold" ||
    s === "hold" ||
    s === "negotiating" ||
    s === "draft"
  ) {
    return "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border-amber-200 dark:border-amber-800";
  }
  if (
    s === "unpaid" ||
    s === "overdue" ||
    s === "cancelled" ||
    s === "canceled" ||
    s === "failed" ||
    s === "returned" ||
    s === "rejected" ||
    s === "suspended" ||
    s === "past_due" ||
    s === "inactive" ||
    s === "expense"
  ) {
    return "bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-300 border-red-200 dark:border-red-800";
  }
  return "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 border-slate-200 dark:border-slate-700";
}

const ONES = [
  "",
  "One",
  "Two",
  "Three",
  "Four",
  "Five",
  "Six",
  "Seven",
  "Eight",
  "Nine",
  "Ten",
  "Eleven",
  "Twelve",
  "Thirteen",
  "Fourteen",
  "Fifteen",
  "Sixteen",
  "Seventeen",
  "Eighteen",
  "Nineteen",
];
const TENS = [
  "",
  "",
  "Twenty",
  "Thirty",
  "Forty",
  "Fifty",
  "Sixty",
  "Seventy",
  "Eighty",
  "Ninety",
];
const SCALES = ["", "Thousand", "Million", "Billion", "Trillion"];

function chunkToWords(num: number): string {
  const parts: string[] = [];
  const hundreds = Math.floor(num / 100);
  const rem = num % 100;
  if (hundreds > 0) parts.push(`${ONES[hundreds]} Hundred`);
  if (rem >= 20) {
    const t = Math.floor(rem / 10);
    const o = rem % 10;
    parts.push(o > 0 ? `${TENS[t]} ${ONES[o]}` : TENS[t]);
  } else if (rem > 0) {
    parts.push(ONES[rem]);
  }
  return parts.join(" ");
}

export function numberToWords(n: number): string {
  if (!Number.isFinite(n)) return "Zero";
  const rounded = round2(n);
  if (rounded === 0) return "Zero";

  const sign = rounded < 0 ? "Minus " : "";
  const abs = Math.abs(rounded);
  let whole = Math.floor(abs);
  const fraction = Math.round((abs - whole) * 100);

  let wholeWords = "";
  if (whole === 0) {
    wholeWords = "Zero";
  } else {
    const groups: string[] = [];
    let scaleIdx = 0;
    while (whole > 0 && scaleIdx < SCALES.length) {
      const chunk = whole % 1000;
      if (chunk > 0) {
        const words = chunkToWords(chunk);
        groups.unshift(SCALES[scaleIdx] ? `${words} ${SCALES[scaleIdx]}` : words);
      }
      whole = Math.floor(whole / 1000);
      scaleIdx++;
    }
    wholeWords = groups.join(" ");
  }

  if (fraction > 0) {
    return `${sign}${wholeWords} and ${chunkToWords(fraction)}/100`;
  }
  return `${sign}${wholeWords}`;
}

export type PeriodRangeKey =
  | "month"
  | "last3month"
  | "last6month"
  | "last12month"
  | "year"
  | "financialyear"
  | "custom"
  | "all";

export function resolvePeriodRange(
  period: string,
  fromDateParam?: string | null,
  toDateParam?: string | null,
  now: Date = new Date()
): {
  from: Date | null;
  to: Date;
  prevFrom: Date | null;
  prevTo: Date | null;
} {
  const todayEnd = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    23,
    59,
    59,
    999
  );

  let from: Date | null = null;
  let to: Date = todayEnd;

  switch (period) {
    case "month":
      from = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
      break;
    case "last3month":
      from = new Date(now.getFullYear(), now.getMonth() - 2, 1, 0, 0, 0, 0);
      break;
    case "last6month":
      from = new Date(now.getFullYear(), now.getMonth() - 5, 1, 0, 0, 0, 0);
      break;
    case "last12month":
    case "year":
      from = new Date(now.getFullYear(), now.getMonth() - 11, 1, 0, 0, 0, 0);
      break;
    case "financialyear":
      from =
        now.getMonth() >= 6
          ? new Date(now.getFullYear(), 6, 1, 0, 0, 0, 0)
          : new Date(now.getFullYear() - 1, 6, 1, 0, 0, 0, 0);
      break;
    case "custom":
      if (fromDateParam && toDateParam) {
        const parsedFrom = new Date(fromDateParam);
        const parsedTo = new Date(toDateParam);
        if (!Number.isNaN(parsedFrom.getTime()) && !Number.isNaN(parsedTo.getTime())) {
          from = parsedFrom;
          to = parsedTo;
        }
      }
      break;
    case "all":
    default:
      from = null;
      break;
  }

  let prevFrom: Date | null = null;
  let prevTo: Date | null = null;
  if (from) {
    const durationMs = Math.max(1, to.getTime() - from.getTime());
    prevTo = new Date(from.getTime() - 1);
    prevFrom = new Date(prevTo.getTime() - durationMs);
  }

  return { from, to, prevFrom, prevTo };
}

export function monthKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

export function monthLabel(key: string): string {
  const [y, m] = key.split("-").map(Number);
  if (!Number.isFinite(y) || !Number.isFinite(m)) return key;
  return new Date(y, m - 1, 1).toLocaleDateString("en-US", {
    month: "short",
    year: "2-digit",
  });
}

export function pctChange(current: number, previous: number | null): number | null {
  if (previous === null || Math.abs(previous) < 0.005) return null;
  return round2(((current - previous) / Math.abs(previous)) * 100);
}

export function resolveCountryName(codeOrName: string | null | undefined): string {
  if (!codeOrName) return "";
  const trimmed = codeOrName.trim();
  if (!trimmed) return "";
  if (trimmed.length === 2) {
    const country = Country.getCountryByCode(trimmed.toUpperCase());
    if (country) return country.name;
  }
  return trimmed;
}

export function resolveStateName(
  stateCode: string | null | undefined,
  countryCode?: string | null
): string {
  if (!stateCode) return "";
  const trimmed = stateCode.trim();
  if (!countryCode) return trimmed;
  const state = State.getStateByCodeAndCountry(
    trimmed.toUpperCase(),
    countryCode.trim().toUpperCase()
  );
  return state ? state.name : trimmed;
}

export function normalizeZoneKey(raw: string | number | null | undefined): string {
  if (raw === null || raw === undefined) return "";
  const cleaned = String(raw).trim().toLowerCase().replace(/^zone\s*/i, "");
  return cleaned.replace(/^0+(?=\d)/, "");
}

export function getColumnIndex(
  headers: string[],
  header: string,
  alternatives: string[] = []
): number {
  const norm = (s: string) =>
    String(s ?? "")
      .trim()
      .toLowerCase()
      .replace(/[_-]+/g, " ")
      .replace(/\s+/g, " ");
  const normalizedHeaders = headers.map(norm);
  const targets = [header, ...alternatives].map(norm);
  for (const target of targets) {
    const exact = normalizedHeaders.indexOf(target);
    if (exact !== -1) return exact;
  }
  for (const target of targets) {
    const partial = normalizedHeaders.findIndex((h) => h.includes(target));
    if (partial !== -1) return partial;
  }
  return -1;
}

const FLEXIBLE_DATE_FORMATS = [
  "dd-MMM-yyyy",
  "d-MMM-yyyy",
  "dd-MMM-yy",
  "d-MMM-yy",
  "dd/MM/yyyy",
  "d/M/yyyy",
  "yyyy-MM-dd",
  "MM/dd/yyyy",
  "dd-MM-yyyy",
];

export function parseFlexibleDate(value: unknown): Date | null {
  if (value === null || value === undefined || value === "") return null;
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value;
  if (typeof value === "number" && Number.isFinite(value)) {
    const utcDays = Math.floor(value - 25569);
    const d = new Date(utcDays * 86400 * 1000);
    if (!Number.isNaN(d.getTime())) return d;
  }
  if (typeof value === "string") {
    const s = value.trim();
    if (!s) return null;
    for (const fmt of FLEXIBLE_DATE_FORMATS) {
      const d = parse(s, fmt, new Date(), fmt.includes("MMM") ? { locale: enUS } : undefined);
      if (isValid(d)) return d;
    }
    const fallback = new Date(s);
    if (!Number.isNaN(fallback.getTime())) return fallback;
  }
  return null;
}

export function parseAmount(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") {
    const cleaned = value.replace(/[, ]/g, "").trim();
    if (!cleaned) return null;
    const n = parseFloat(cleaned);
    if (Number.isFinite(n)) return n;
  }
  return null;
}

/** Generate companion vendor invoice number (customer invoice + 2). */
export function generateVendorInvoiceNumber(customerInvoiceNumber: string): string {
  const customerNumber = parseInt(customerInvoiceNumber, 10);
  if (Number.isNaN(customerNumber)) return "600002";
  return (customerNumber + 2).toString().padStart(6, "0");
}

/** Same format as add-shipment / bulk-upload customer & vendor invoice DEBIT lines. */
export function buildShipmentDebitTransactionLineDescription(
  trackingId: string,
  country: string,
  packaging: string,
  weightKg: number
): string {
  return `Tracking: ${trackingId} | Country: ${country} | Type: ${packaging} | Weight: ${weightKg}Kg`;
}

export function isUniqueViolation(e: unknown): boolean {
  if (
    typeof e === "object" &&
    e !== null &&
    "code" in e &&
    (e as { code?: unknown }).code === "P2002"
  ) {
    const meta = (e as { meta?: { target?: string | string[] } }).meta;
    const target = Array.isArray(meta?.target)
      ? meta.target.join(",")
      : String(meta?.target || "");
    if (target.includes("trackingId") || target.includes("referenceNumber")) {
      return false;
    }
    return true;
  }
  return false;
}

export async function withUniqueRetry<T>(
  fn: () => Promise<T>,
  opts: { retries?: number; onRetry?: () => Promise<void> | void } = {}
): Promise<T> {
  const max = Math.max(1, opts.retries ?? 2);
  let lastError: unknown;

  for (let attempt = 0; attempt <= max; attempt++) {
    try {
      return await fn();
    } catch (e) {
      if (!isUniqueViolation(e) || attempt === max) throw e;
      lastError = e;
      await opts.onRetry?.();
    }
  }
  throw lastError;
}
