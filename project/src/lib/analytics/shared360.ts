import {
  money,
  monthKey,
  monthLabel,
  round2 as formatRound2,
} from "@/lib/core/format";
import { resolveCountryName as resolveCountryBase } from "@/lib/core/geo";

export { money, monthKey, monthLabel };

export const MS_PER_HOUR = 3_600_000;
export const MS_PER_DAY = 86_400_000;

export type DeliveryBucket = "delivered" | "in_transit" | "exception" | "pending";
export type HealthStatus = "strong" | "moderate" | "risk";
export type HealthTier = "Excellent" | "Healthy" | "Watch" | "At Risk";
export type InsightSeverity = "positive" | "info" | "warning" | "critical";

export interface HealthFactor {
  key: string;
  label: string;
  score: number;
  weight: number;
  detail: string;
  status: HealthStatus;
}

export interface InsightItem {
  id: string;
  severity: InsightSeverity;
  title: string;
  description: string;
  metric?: string;
}

export interface BreakdownItem {
  key: string;
  label: string;
  count: number;
  value: number;
  weight: number;
  sharePct: number;
}

export interface AllocatableInvoice {
  id: number;
  invoiceNumber: string;
  invoiceDate: Date | string;
  status: string;
  totalAmount: unknown;
  allocations?: Array<{ amount: unknown; paymentId: number }>;
}

export interface AllocatablePayment {
  transactionType: string;
  amount: unknown;
  invoice: string | null;
  allocations?: Array<{ invoiceId: number; amount: unknown }>;
}

export interface InvoiceSettlement {
  totalAmount: number;
  paidAmount: number;
  dueAmount: number;
  paymentPct: number;
  ageDays: number;
  isOverdue: boolean;
}

// ─── Numeric & Money Helpers ─────────────────────────────────────────────────

export function round2(n: number): number {
  return Number.isFinite(n) ? formatRound2(n) : 0;
}

export function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

export function pctDelta(
  current: number,
  previous: number,
  zeroBaseAs100 = false
): number | null {
  if (!Number.isFinite(previous) || Math.abs(previous) < 0.0001) {
    return zeroBaseAs100 && current > 0 ? 100 : null;
  }
  return round2(((current - previous) / Math.abs(previous)) * 100);
}

export function shareOf(part: number, total: number): number {
  return total > 0 ? round2((part / total) * 100) : 0;
}

export function sumBy<T>(items: readonly T[], fn: (item: T) => number): number {
  let total = 0;
  for (const item of items) total += fn(item);
  return total;
}

export function fmtCurrencyInt(currency: string, value: number): string {
  return `${currency} ${Math.round(value).toLocaleString()}`;
}

export function computeGrossMargin(
  revenue: number,
  cost: number
): { grossProfit: number; grossMarginPct: number } {
  const grossProfit = round2(cost > 0 ? revenue - cost : 0);
  const grossMarginPct = revenue > 0 && cost > 0 ? round2((grossProfit / revenue) * 100) : 0;
  return { grossProfit, grossMarginPct };
}

// ─── Date Parsing, Diffs & Windows ───────────────────────────────────────────

export function toDate(value: Date | string | null | undefined): Date | null {
  if (value == null || value === "") return null;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function toIsoString(value: Date | string): string {
  return new Date(value).toISOString();
}

export function daysBetween(
  from: Date | string | null | undefined,
  to: Date | string | null | undefined,
  opts?: { round?: "floor" | "ceil" | "round" | "exact"; clampMinZero?: boolean }
): number | null {
  const a = toDate(from);
  const b = toDate(to);
  if (!a || !b) return null;
  const raw = (b.getTime() - a.getTime()) / MS_PER_DAY;
  const mode = opts?.round ?? "floor";
  const val =
    mode === "ceil"
      ? Math.ceil(raw)
      : mode === "round"
        ? Math.round(raw)
        : mode === "exact"
          ? round2(raw)
          : Math.floor(raw);
  return opts?.clampMinZero ? Math.max(0, val) : val;
}

export function ageInDays(dateVal: Date | string, now: Date): number {
  return daysBetween(dateVal, now, { round: "floor", clampMinZero: true }) ?? 0;
}

export function inDateWindow(dateVal: Date | string, from: Date | null, to: Date): boolean {
  const d = toDate(dateVal);
  if (!d) return false;
  const t = d.getTime();
  return (!from || t >= from.getTime()) && t <= to.getTime();
}

// ─── Destination & Delivery Status Bucketing ─────────────────────────────────

export function resolveCountryName(codeOrName: string | null | undefined): string {
  return resolveCountryBase(codeOrName) || "Unknown";
}

const EXCEPTION_STATUS_RE = /(lost|fail|cancel|return|hold)/;

export function classifyDeliveryBucket(status: string | null | undefined): DeliveryBucket {
  const s = (status || "").trim().toLowerCase();
  if (!s || s === "pending" || s === "processed" || s === "awaiting payment") return "pending";
  if (s.includes("deliver") && !s.includes("out for")) return "delivered";
  if (EXCEPTION_STATUS_RE.test(s)) return "exception";
  return "in_transit";
}

export function isDeliveredStatus(status: string | null | undefined): boolean {
  return classifyDeliveryBucket(status) === "delivered";
}

export function isExceptionStatus(status: string | null | undefined): boolean {
  return EXCEPTION_STATUS_RE.test((status || "").trim().toLowerCase());
}

// ─── Invoice Payment Allocation & Settlement ─────────────────────────────────

export function computePaidByInvoiceId(
  invoices: readonly AllocatableInvoice[],
  payments: readonly AllocatablePayment[],
  transactionTypeFilter?: string
): Map<number, number> {
  const paidById = new Map<number, number>();
  const idByNum = new Map<string, number>();

  for (const inv of invoices) {
    idByNum.set(inv.invoiceNumber, inv.id);
    const allocSum = sumBy(inv.allocations ?? [], (a) => money(a.amount));
    paidById.set(inv.id, round2(allocSum));
  }

  for (const pay of payments) {
    if ((transactionTypeFilter && pay.transactionType !== transactionTypeFilter) || !pay.invoice) {
      continue;
    }
    const invId = idByNum.get(pay.invoice);
    if (invId == null) continue;
    const allocs = pay.allocations ?? [];
    if (allocs.some((a) => a.invoiceId === invId)) continue;
    const elsewhere = sumBy(allocs, (a) => money(a.amount));
    const unallocated = Math.max(0, round2(money(pay.amount) - elsewhere));
    if (unallocated > 0) {
      paidById.set(invId, round2((paidById.get(invId) ?? 0) + unallocated));
    }
  }
  return paidById;
}

export function computeInvoiceSettlement(
  inv: AllocatableInvoice,
  paidTotal: number,
  now: Date
): InvoiceSettlement {
  const totalAmount = round2(money(inv.totalAmount));
  const paidAmount = round2(Math.min(totalAmount, paidTotal));
  const dueAmount =
    inv.status === "Cancelled" || (inv.status === "Paid" && paidAmount === 0)
      ? 0
      : round2(Math.max(0, totalAmount - paidAmount));
  const ageDays = ageInDays(inv.invoiceDate, now);
  const paymentPct =
    totalAmount > 0
      ? inv.status === "Paid" && dueAmount === 0
        ? 100
        : Math.min(100, Math.round((paidAmount / totalAmount) * 100))
      : 0;
  return {
    totalAmount,
    paidAmount,
    dueAmount,
    paymentPct,
    ageDays,
    isOverdue: inv.status !== "Cancelled" && dueAmount > 0.01 && ageDays > 30,
  };
}

export function findInvoiceByProfile<
  T extends { profile: string; customerId: number | null; vendorId: number | null },
>(invoices: readonly T[], role: "Customer" | "Vendor"): T | null {
  return (
    invoices.find((inv) =>
      role === "Customer"
        ? inv.profile === "Customer" || (!inv.profile && Boolean(inv.customerId) && !inv.vendorId)
        : inv.profile === "Vendor" || (!inv.profile && Boolean(inv.vendorId) && !inv.customerId)
    ) ?? null
  );
}

// ─── Health Scoring & Factors ────────────────────────────────────────────────

export function toHealthStatus(score: number): HealthStatus {
  return score >= 75 ? "strong" : score >= 45 ? "moderate" : "risk";
}

export function makeHealthFactor(
  key: string,
  label: string,
  score: number,
  weight: number,
  detail: string
): HealthFactor {
  const clamped = clamp(Math.round(score), 0, 100);
  return { key, label, score: clamped, weight, detail, status: toHealthStatus(clamped) };
}

export function computeWeightedScore(factors: readonly HealthFactor[], maxCap?: number): number {
  const weighted = sumBy(factors, (f) => f.score * (f.weight / 100));
  return Math.round(maxCap != null ? Math.min(weighted, maxCap) : weighted);
}

export function scoreToHealthTier(score: number): HealthTier {
  if (score >= 82) return "Excellent";
  if (score >= 65) return "Healthy";
  if (score >= 45) return "Watch";
  return "At Risk";
}

// ─── Insights & Breakdown Ranking ────────────────────────────────────────────

export function createInsightCollector(limit = 6) {
  const items: InsightItem[] = [];
  return {
    add(
      id: string,
      severity: InsightSeverity,
      title: string,
      description: string,
      metric?: string
    ): void {
      items.push(
        metric !== undefined
          ? { id, severity, title, description, metric }
          : { id, severity, title, description }
      );
    },
    get length(): number {
      return items.length;
    },
    list(): InsightItem[] {
      return items.slice(0, limit);
    },
  };
}

export function buildBreakdown(
  items: ReadonlyArray<{ key: string; label: string; value: number; weight: number }>
): BreakdownItem[] {
  const map = new Map<string, { label: string; count: number; value: number; weight: number }>();
  let totalVal = 0;
  let totalCount = 0;

  for (const item of items) {
    const k = item.key || "Unknown";
    const entry = map.get(k);
    if (entry) {
      entry.count += 1;
      entry.value += item.value;
      entry.weight += item.weight;
    } else {
      map.set(k, { label: item.label || k, count: 1, value: item.value, weight: item.weight });
    }
    totalVal += item.value;
    totalCount += 1;
  }

  return Array.from(map.entries())
    .map(([key, v]) => ({
      key,
      label: v.label,
      count: v.count,
      value: round2(v.value),
      weight: round2(v.weight),
      sharePct: totalVal > 0 ? shareOf(v.value, totalVal) : shareOf(v.count, totalCount),
    }))
    .sort((a, b) => b.value - a.value || b.count - a.count);
}

export function buildShipmentBreakdown<T>(
  rows: readonly T[],
  extract: (row: T) => { key: string; label?: string; value: number; weight?: number }
): BreakdownItem[] {
  return buildBreakdown(
    rows.map((r) => {
      const e = extract(r);
      return { key: e.key, label: e.label ?? e.key, value: e.value, weight: e.weight ?? 0 };
    })
  );
}
