import { Country } from "country-state-city";
import { money } from "@/lib/money";

export type Customer360Period = "30d" | "90d" | "6m" | "12m" | "ytd" | "all" | "custom";

export interface PeriodBounds {
  key: Customer360Period;
  label: string;
  from: Date | null;
  to: Date;
  previousFrom: Date | null;
  previousTo: Date | null;
}

export interface ShipmentInput {
  id: number;
  trackingId: string | null;
  invoiceNumber: string | null;
  referenceNumber: string;
  senderName: string;
  recipientName: string;
  destination: string;
  deliveryStatus: string | null;
  trackingStatus: string | null;
  invoiceStatus: string | null;
  shippingMode: string | null;
  packaging: string | null;
  vendor: string | null;
  serviceMode: string | null;
  weight: number;
  totalWeight: number;
  totalPackages: number;
  amount: number;
  totalCost: unknown;
  cos: unknown;
  shipmentDate: Date | string;
  createdAt: Date | string;
}

export interface InvoiceInput {
  id: number;
  invoiceNumber: string;
  invoiceDate: Date | string;
  trackingNumber: string | null;
  destination: string;
  weight: number;
  profile: string;
  status: string;
  totalAmount: unknown;
  currency: string;
  shipmentId: number | null;
  createdAt: Date | string;
  allocations?: Array<{ amount: unknown; paymentId: number }>;
}

export interface PaymentInput {
  id: number;
  transactionType: string;
  category: string;
  date: Date | string;
  amount: unknown;
  mode: string | null;
  reference: string | null;
  invoice: string | null;
  description: string | null;
  allocations?: Array<{ invoiceId: number; amount: unknown }>;
}

export interface CreditNoteInput {
  id: number;
  creditNoteNumber: string;
  type: string;
  amount: unknown;
  date: Date | string;
  description: string | null;
  currency: string;
  invoiceId: number | null;
}

export interface CustomerTxInput {
  id: number;
  type: string;
  amount: unknown;
  description: string;
  reference: string | null;
  invoice: string | null;
  previousBalance: unknown;
  newBalance: unknown;
  createdAt: Date | string;
}

export interface HealthFactor {
  key: string;
  label: string;
  score: number; // 0..100
  weight: number; // percentage summing to 100
  detail: string;
  status: "strong" | "moderate" | "risk";
}

export interface InsightItem {
  id: string;
  severity: "positive" | "info" | "warning" | "critical";
  title: string;
  description: string;
  metric?: string;
}

export interface AgingBucket {
  key: "0-30" | "31-60" | "61-90" | "90+";
  label: string;
  count: number;
  amount: number;
  sharePct: number;
}

export interface BreakdownItem {
  key: string;
  label: string;
  count: number;
  value: number;
  weight: number;
  sharePct: number;
}

export interface TimeSeriesPoint {
  key: string;
  label: string;
  revenue: number;
  cost: number;
  profit: number;
  shipments: number;
  weight: number;
  collected: number;
}

export interface RecipientMetric {
  name: string;
  shipments: number;
  revenue: number;
  weight: number;
  destinations: string[];
  lastShippedAt: string | null;
}

export interface DocumentHealth {
  status: "valid" | "expiring_soon" | "expired" | "no_expiry" | "missing";
  label: string;
  daysRemaining: number | null;
  expiryDate: string | null;
}

export interface Customer360Kpis {
  sentShipments: number;
  receivedShipments: number;
  totalShipments: number;
  revenue: number;
  cost: number;
  grossProfit: number;
  grossMarginPct: number;
  avgOrderValue: number;
  totalWeightKg: number;
  avgWeightKg: number;
  deliveredCount: number;
  inTransitCount: number;
  exceptionCount: number;
  deliveryRatePct: number;
  totalCollected: number;
  collectionRatePct: number;
  outstandingReceivable: number;
  creditBalance: number;
  netBalance: number;
  creditLimit: number;
  creditUtilizationPct: number;
  creditNotesCredit: number;
  creditNotesDebit: number;
  uniqueDestinations: number;
  uniqueRecipients: number;
  activeDays: number;
  avgDaysToPay: number | null;
  orgRank: number | null;
  orgCustomerCount: number;
  revenueSharePct: number;
}

export interface Customer360Deltas {
  revenuePct: number | null;
  shipmentsPct: number | null;
  profitPct: number | null;
  avgOrderValuePct: number | null;
  collectedPct: number | null;
}

const MS_PER_DAY = 86_400_000;

export function round2(n: number): number {
  return Math.round((Number.isFinite(n) ? n : 0) * 100) / 100;
}

export function resolveCountryName(codeOrName: string | null | undefined): string {
  const raw = (codeOrName || "").trim();
  if (!raw) return "Unknown";
  if (raw.length === 2) {
    const found = Country.getCountryByCode(raw.toUpperCase());
    if (found?.name) return found.name;
  }
  return raw;
}

export function resolveStateName(
  countryCode: string | null | undefined,
  stateCode: string | null | undefined
): string {
  const st = (stateCode || "").trim();
  if (!st) return "";
  const cc = (countryCode || "").trim().toUpperCase();
  if (cc.length === 2 && st.length <= 3) {
    try {
      // Dynamic import avoided; fallback cleanly to state code
      return st;
    } catch {
      return st;
    }
  }
  return st;
}

export function resolvePeriodBounds(
  periodRaw: string | null | undefined,
  customFrom?: string | null,
  customTo?: string | null,
  now: Date = new Date()
): PeriodBounds {
  const allowed: Customer360Period[] = ["30d", "90d", "6m", "12m", "ytd", "all", "custom"];
  const key: Customer360Period = allowed.includes(periodRaw as Customer360Period)
    ? (periodRaw as Customer360Period)
    : "12m";

  const end = new Date(now);
  end.setHours(23, 59, 59, 999);

  if (key === "all") {
    return {
      key,
      label: "All Time",
      from: null,
      to: end,
      previousFrom: null,
      previousTo: null,
    };
  }

  if (key === "custom") {
    const f = customFrom ? new Date(customFrom) : null;
    const t = customTo ? new Date(customTo) : end;
    if (f && !isNaN(f.getTime()) && !isNaN(t.getTime()) && f <= t) {
      f.setHours(0, 0, 0, 0);
      t.setHours(23, 59, 59, 999);
      const span = Math.max(MS_PER_DAY, t.getTime() - f.getTime());
      const prevTo = new Date(f.getTime() - 1);
      const prevFrom = new Date(prevTo.getTime() - span);
      return {
        key,
        label: "Custom Range",
        from: f,
        to: t,
        previousFrom: prevFrom,
        previousTo: prevTo,
      };
    }
  }

  let from = new Date(end);
  let label = "Last 12 Months";
  if (key === "30d") {
    from = new Date(end.getTime() - 29 * MS_PER_DAY);
    label = "Last 30 Days";
  } else if (key === "90d") {
    from = new Date(end.getTime() - 89 * MS_PER_DAY);
    label = "Last 90 Days";
  } else if (key === "6m") {
    from = new Date(end.getFullYear(), end.getMonth() - 5, 1);
    label = "Last 6 Months";
  } else if (key === "ytd") {
    from = new Date(end.getFullYear(), 0, 1);
    label = "Year to Date";
  } else {
    from = new Date(end.getFullYear(), end.getMonth() - 11, 1);
    label = "Last 12 Months";
  }
  from.setHours(0, 0, 0, 0);

  const spanMs = Math.max(MS_PER_DAY, end.getTime() - from.getTime());
  const previousTo = new Date(from.getTime() - 1);
  const previousFrom = new Date(previousTo.getTime() - spanMs);

  return {
    key,
    label,
    from,
    to: end,
    previousFrom,
    previousTo,
  };
}

export function pctDelta(current: number, previous: number): number | null {
  if (!Number.isFinite(previous) || Math.abs(previous) < 0.0001) {
    return current > 0 ? 100 : null;
  }
  return round2(((current - previous) / Math.abs(previous)) * 100);
}

export function evaluateDocumentHealth(
  docType: string | null | undefined,
  docNumber: string | null | undefined,
  docExpiry: string | null | undefined,
  now: Date = new Date()
): DocumentHealth {
  const hasDoc = Boolean((docType || "").trim() || (docNumber || "").trim());
  if (!hasDoc) {
    return {
      status: "missing",
      label: "Missing KYC",
      daysRemaining: null,
      expiryDate: null,
    };
  }
  if (!docExpiry || !docExpiry.trim()) {
    return {
      status: "no_expiry",
      label: "No Expiry Recorded",
      daysRemaining: null,
      expiryDate: null,
    };
  }
  const parsed = new Date(docExpiry);
  if (isNaN(parsed.getTime())) {
    return {
      status: "no_expiry",
      label: docExpiry,
      daysRemaining: null,
      expiryDate: docExpiry,
    };
  }
  const diffDays = Math.ceil((parsed.getTime() - now.getTime()) / MS_PER_DAY);
  if (diffDays < 0) {
    return {
      status: "expired",
      label: `Expired ${Math.abs(diffDays)}d ago`,
      daysRemaining: diffDays,
      expiryDate: parsed.toISOString(),
    };
  }
  if (diffDays <= 30) {
    return {
      status: "expiring_soon",
      label: `Expiring in ${diffDays}d`,
      daysRemaining: diffDays,
      expiryDate: parsed.toISOString(),
    };
  }
  return {
    status: "valid",
    label: "Verified",
    daysRemaining: diffDays,
    expiryDate: parsed.toISOString(),
  };
}

function inWindow(dateVal: Date | string, from: Date | null, to: Date): boolean {
  const t = new Date(dateVal).getTime();
  if (isNaN(t)) return false;
  if (from && t < from.getTime()) return false;
  return t <= to.getTime();
}

export function classifyDeliveryBucket(status: string | null | undefined): "delivered" | "in_transit" | "exception" | "pending" {
  const s = (status || "").trim().toLowerCase();
  if (!s || s === "pending" || s === "processed" || s === "awaiting payment") return "pending";
  if (s.includes("deliver") && !s.includes("out for")) return "delivered";
  if (s.includes("lost") || s.includes("fail") || s.includes("cancel") || s.includes("return") || s.includes("hold")) {
    return "exception";
  }
  return "in_transit";
}

function toMonthKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function formatMonthLabel(key: string): string {
  const [y, m] = key.split("-").map(Number);
  const dt = new Date(y, (m || 1) - 1, 1);
  return dt.toLocaleDateString("en-US", { month: "short", year: "2-digit" });
}

function buildBreakdown(
  items: Array<{ key: string; label: string; value: number; weight: number }>
): BreakdownItem[] {
  const map = new Map<string, { label: string; count: number; value: number; weight: number }>();
  for (const item of items) {
    const k = item.key || "Unknown";
    const existing = map.get(k);
    if (existing) {
      existing.count += 1;
      existing.value += item.value;
      existing.weight += item.weight;
    } else {
      map.set(k, {
        label: item.label || k,
        count: 1,
        value: item.value,
        weight: item.weight,
      });
    }
  }
  const totalVal = Array.from(map.values()).reduce((s, v) => s + v.value, 0);
  const totalCount = Array.from(map.values()).reduce((s, v) => s + v.count, 0);
  return Array.from(map.entries())
    .map(([key, v]) => ({
      key,
      label: v.label,
      count: v.count,
      value: round2(v.value),
      weight: round2(v.weight),
      sharePct:
        totalVal > 0
          ? round2((v.value / totalVal) * 100)
          : totalCount > 0
          ? round2((v.count / totalCount) * 100)
          : 0,
    }))
    .sort((a, b) => b.value - a.value || b.count - a.count);
}

export function buildAgingBuckets(
  invoices: Array<{
    id: number;
    invoiceNumber: string;
    invoiceDate: Date | string;
    totalAmount: number;
    paidAmount: number;
    dueAmount: number;
    status: string;
  }>,
  now: Date = new Date()
): { buckets: AgingBucket[]; totalOpen: number; overdueCount: number } {
  const defs: Array<{ key: AgingBucket["key"]; label: string; min: number; max: number }> = [
    { key: "0-30", label: "0–30 Days", min: 0, max: 30 },
    { key: "31-60", label: "31–60 Days", min: 31, max: 60 },
    { key: "61-90", label: "61–90 Days", min: 61, max: 90 },
    { key: "90+", label: "90+ Days", min: 91, max: Infinity },
  ];
  const counts = new Map<AgingBucket["key"], { count: number; amount: number }>();
  defs.forEach((d) => counts.set(d.key, { count: 0, amount: 0 }));

  let totalOpen = 0;
  let overdueCount = 0;
  for (const inv of invoices) {
    if (inv.status === "Cancelled" || inv.dueAmount <= 0.01) continue;
    const invDate = new Date(inv.invoiceDate);
    const ageDays = isNaN(invDate.getTime())
      ? 0
      : Math.max(0, Math.floor((now.getTime() - invDate.getTime()) / MS_PER_DAY));
    const bucketDef = defs.find((d) => ageDays >= d.min && ageDays <= d.max) ?? defs[3];
    const entry = counts.get(bucketDef.key)!;
    entry.count += 1;
    entry.amount += inv.dueAmount;
    totalOpen += inv.dueAmount;
    if (ageDays > 30) overdueCount += 1;
  }

  return {
    buckets: defs.map((d) => {
      const e = counts.get(d.key)!;
      return {
        key: d.key,
        label: d.label,
        count: e.count,
        amount: round2(e.amount),
        sharePct: totalOpen > 0 ? round2((e.amount / totalOpen) * 100) : 0,
      };
    }),
    totalOpen: round2(totalOpen),
    overdueCount,
  };
}

export function computeCustomerHealth(params: {
  allSentShipmentsCount: number;
  daysSinceLastShipment: number | null;
  periodShipments: number;
  prevPeriodShipments: number;
  revenueDeltaPct: number | null;
  collectionRatePct: number;
  creditUtilizationPct: number;
  creditLimit: number;
  overdueInvoiceCount: number;
  overdueAmount: number;
  deliveryRatePct: number;
  hasAnyRevenue: boolean;
  totalRevenueAllTime: number;
  orgRevenueSharePct: number;
  activeStatus: string;
}): {
  score: number;
  tier: "Excellent" | "Healthy" | "Watch" | "At Risk" | "New";
  segment: "VIP" | "Growth" | "Steady" | "At Risk" | "Dormant" | "New";
  churnRisk: "Low" | "Medium" | "High";
  factors: HealthFactor[];
} {
  const {
    allSentShipmentsCount,
    daysSinceLastShipment,
    periodShipments,
    revenueDeltaPct,
    collectionRatePct,
    creditUtilizationPct,
    creditLimit,
    overdueInvoiceCount,
    deliveryRatePct,
    totalRevenueAllTime,
    orgRevenueSharePct,
    activeStatus,
  } = params;

  if (allSentShipmentsCount === 0 && totalRevenueAllTime <= 0) {
    return {
      score: 50,
      tier: "New",
      segment: "New",
      churnRisk: "Medium",
      factors: [
        {
          key: "recency",
          label: "Recency",
          score: 50,
          weight: 25,
          detail: "No shipments dispatched yet",
          status: "moderate",
        },
        {
          key: "momentum",
          label: "Revenue Momentum",
          score: 50,
          weight: 25,
          detail: "Awaiting first order activity",
          status: "moderate",
        },
        {
          key: "payment",
          label: "Payment Discipline",
          score: 100,
          weight: 25,
          detail: "Clean balance — no overdue invoices",
          status: "strong",
        },
        {
          key: "reliability",
          label: "Delivery Reliability",
          score: 50,
          weight: 15,
          detail: "No delivery history recorded yet",
          status: "moderate",
        },
        {
          key: "credit",
          label: "Credit Headroom",
          score: 100,
          weight: 10,
          detail: creditLimit > 0 ? "0% credit limit utilized" : "No credit limit cap set",
          status: "strong",
        },
      ],
    };
  }

  // Recency score (25%)
  let recencyScore = 100;
  let recencyDetail = "Active this week";
  if (daysSinceLastShipment == null) {
    recencyScore = 30;
    recencyDetail = "No recent shipment date";
  } else if (daysSinceLastShipment <= 14) {
    recencyScore = 100;
    recencyDetail = `Last shipped ${daysSinceLastShipment}d ago`;
  } else if (daysSinceLastShipment <= 30) {
    recencyScore = 88;
    recencyDetail = `Last shipped ${daysSinceLastShipment}d ago`;
  } else if (daysSinceLastShipment <= 60) {
    recencyScore = 65;
    recencyDetail = `${daysSinceLastShipment}d since last shipment`;
  } else if (daysSinceLastShipment <= 90) {
    recencyScore = 40;
    recencyDetail = `${daysSinceLastShipment}d quiet — follow up`;
  } else {
    recencyScore = 15;
    recencyDetail = `Dormant for ${daysSinceLastShipment}d`;
  }

  // Momentum score (25%)
  let momentumScore = 65;
  let momentumDetail = `${periodShipments} shipments in selected period`;
  if (revenueDeltaPct != null) {
    if (revenueDeltaPct >= 20) {
      momentumScore = 100;
      momentumDetail = `Revenue up +${revenueDeltaPct}% vs prior period`;
    } else if (revenueDeltaPct >= 0) {
      momentumScore = 82;
      momentumDetail = `Steady growth (+${revenueDeltaPct}%)`;
    } else if (revenueDeltaPct >= -20) {
      momentumScore = 58;
      momentumDetail = `Mild dip (${revenueDeltaPct}%) vs prior period`;
    } else {
      momentumScore = 28;
      momentumDetail = `Sharp drop (${revenueDeltaPct}%) vs prior period`;
    }
  } else if (periodShipments === 0) {
    momentumScore = 25;
    momentumDetail = "No orders in selected period";
  }

  // Payment discipline (25%)
  let paymentScore = Math.max(0, Math.min(100, Math.round(collectionRatePct)));
  if (overdueInvoiceCount > 0) {
    paymentScore = Math.max(10, paymentScore - Math.min(40, overdueInvoiceCount * 10));
  }
  const paymentDetail =
    overdueInvoiceCount > 0
      ? `${overdueInvoiceCount} invoice${overdueInvoiceCount === 1 ? "" : "s"} overdue · ${round2(collectionRatePct)}% collected`
      : `${round2(collectionRatePct)}% of invoiced value collected`;

  // Delivery reliability (15%)
  const reliabilityScore = Math.max(20, Math.min(100, Math.round(deliveryRatePct || 85)));
  const reliabilityDetail = `${round2(deliveryRatePct)}% delivered successfully`;

  // Credit headroom (10%)
  let creditScore = 95;
  let creditDetail = "No credit cap configured";
  if (creditLimit > 0) {
    if (creditUtilizationPct <= 50) {
      creditScore = 100;
      creditDetail = `${round2(creditUtilizationPct)}% of credit limit used`;
    } else if (creditUtilizationPct <= 80) {
      creditScore = 70;
      creditDetail = `${round2(creditUtilizationPct)}% of credit limit used`;
    } else if (creditUtilizationPct <= 100) {
      creditScore = 35;
      creditDetail = `High utilization (${round2(creditUtilizationPct)}%)`;
    } else {
      creditScore = 5;
      creditDetail = `Over credit limit (${round2(creditUtilizationPct)}%)`;
    }
  }

  const toStatus = (s: number): HealthFactor["status"] =>
    s >= 75 ? "strong" : s >= 45 ? "moderate" : "risk";

  const factors: HealthFactor[] = [
    { key: "recency", label: "Recency", score: recencyScore, weight: 25, detail: recencyDetail, status: toStatus(recencyScore) },
    { key: "momentum", label: "Revenue Momentum", score: momentumScore, weight: 25, detail: momentumDetail, status: toStatus(momentumScore) },
    { key: "payment", label: "Payment Discipline", score: paymentScore, weight: 25, detail: paymentDetail, status: toStatus(paymentScore) },
    { key: "reliability", label: "Delivery Reliability", score: reliabilityScore, weight: 15, detail: reliabilityDetail, status: toStatus(reliabilityScore) },
    { key: "credit", label: "Credit Headroom", score: creditScore, weight: 10, detail: creditDetail, status: toStatus(creditScore) },
  ];

  const weighted = factors.reduce((s, f) => s + f.score * (f.weight / 100), 0);
  const score = Math.round(activeStatus === "Inactive" ? Math.min(weighted, 45) : weighted);

  const tier: "Excellent" | "Healthy" | "Watch" | "At Risk" | "New" =
    score >= 82 ? "Excellent" : score >= 65 ? "Healthy" : score >= 45 ? "Watch" : "At Risk";

  let churnRisk: "Low" | "Medium" | "High" = "Low";
  if ((daysSinceLastShipment ?? 999) > 90 || score < 45 || activeStatus === "Inactive") {
    churnRisk = "High";
  } else if ((daysSinceLastShipment ?? 0) > 45 || score < 65) {
    churnRisk = "Medium";
  }

  let segment: "VIP" | "Growth" | "Steady" | "At Risk" | "Dormant" | "New" = "Steady";
  if (activeStatus === "Inactive" || (daysSinceLastShipment ?? 0) > 120) {
    segment = "Dormant";
  } else if (orgRevenueSharePct >= 10 || (allSentShipmentsCount >= 20 && score >= 70)) {
    segment = "VIP";
  } else if (revenueDeltaPct != null && revenueDeltaPct >= 20 && periodShipments >= 2) {
    segment = "Growth";
  } else if (churnRisk === "High" || overdueInvoiceCount >= 3) {
    segment = "At Risk";
  } else if (allSentShipmentsCount <= 3 && (daysSinceLastShipment ?? 999) <= 45) {
    segment = "New";
  }

  return { score, tier, segment, churnRisk, factors };
}

export function generateInsights(params: {
  currency: string;
  kpis: Customer360Kpis;
  deltas: Customer360Deltas;
  health: ReturnType<typeof computeCustomerHealth>;
  daysSinceLastShipment: number | null;
  overdueInvoiceCount: number;
  overdueAmount: number;
  topDestination: BreakdownItem | null;
  docHealth: DocumentHealth;
  activeStatus: string;
}): InsightItem[] {
  const {
    currency,
    kpis,
    deltas,
    health,
    daysSinceLastShipment,
    overdueInvoiceCount,
    overdueAmount,
    topDestination,
    docHealth,
    activeStatus,
  } = params;

  const fmt = (v: number) => `${currency} ${Math.round(v).toLocaleString()}`;
  const insights: InsightItem[] = [];

  if (activeStatus === "Inactive") {
    insights.push({
      id: "inactive-account",
      severity: "critical",
      title: "Account marked Inactive",
      description: "Reactivate this profile before creating new shipments or extending credit terms.",
    });
  }

  if (kpis.creditLimit > 0 && kpis.creditUtilizationPct >= 85) {
    insights.push({
      id: "credit-limit",
      severity: kpis.creditUtilizationPct > 100 ? "critical" : "warning",
      title:
        kpis.creditUtilizationPct > 100
          ? "Credit limit exceeded"
          : "Approaching credit limit",
      description: `Receivable balance of ${fmt(kpis.outstandingReceivable)} uses ${kpis.creditUtilizationPct.toFixed(1)}% of the ${fmt(kpis.creditLimit)} credit limit.`,
      metric: `${kpis.creditUtilizationPct.toFixed(0)}%`,
    });
  }

  if (overdueInvoiceCount > 0) {
    insights.push({
      id: "overdue-invoices",
      severity: overdueInvoiceCount >= 3 ? "critical" : "warning",
      title: `${overdueInvoiceCount} overdue invoice${overdueInvoiceCount === 1 ? "" : "s"} (>30d)`,
      description: `Follow up on ${fmt(overdueAmount)} in aged receivables to protect cash flow.`,
      metric: fmt(overdueAmount),
    });
  } else if (kpis.outstandingReceivable === 0 && kpis.revenue > 0) {
    insights.push({
      id: "clean-ar",
      severity: "positive",
      title: "Zero overdue receivables",
      description: `Outstanding balance is fully settled across invoiced shipments.`,
      metric: `${kpis.collectionRatePct.toFixed(0)}% collected`,
    });
  }

  if (docHealth.status === "expired" || docHealth.status === "expiring_soon") {
    insights.push({
      id: "kyc-expiry",
      severity: docHealth.status === "expired" ? "critical" : "warning",
      title: docHealth.status === "expired" ? "KYC document expired" : "KYC document expiring soon",
      description: `Request renewed compliance documentation (${docHealth.label}).`,
    });
  } else if (docHealth.status === "missing") {
    insights.push({
      id: "kyc-missing",
      severity: "info",
      title: "Missing KYC documentation",
      description: "Add CNIC, Passport, NTN, or Tax ID details to complete compliance verification.",
    });
  }

  if (deltas.revenuePct != null && kpis.revenue > 0) {
    if (deltas.revenuePct >= 15) {
      insights.push({
        id: "revenue-growth",
        severity: "positive",
        title: "Strong revenue expansion",
        description: `Billing grew +${deltas.revenuePct}% compared to the preceding period. Ideal candidate for volume-tier pricing.`,
        metric: `+${deltas.revenuePct}%`,
      });
    } else if (deltas.revenuePct <= -20) {
      insights.push({
        id: "revenue-decline",
        severity: "warning",
        title: "Revenue contraction detected",
        description: `Billing declined ${deltas.revenuePct}% vs the prior period. Schedule an account review to diagnose volume shift.`,
        metric: `${deltas.revenuePct}%`,
      });
    }
  }

  if (daysSinceLastShipment != null && daysSinceLastShipment > 45 && activeStatus !== "Inactive") {
    insights.push({
      id: "recency-gap",
      severity: daysSinceLastShipment > 90 ? "warning" : "info",
      title: `No shipments in ${daysSinceLastShipment} days`,
      description: "Re-engagement outreach recommended to prevent churn to competing forwarders.",
      metric: `${daysSinceLastShipment}d idle`,
    });
  }

  if (topDestination && topDestination.sharePct >= 45 && kpis.sentShipments >= 3) {
    insights.push({
      id: "lane-concentration",
      severity: "info",
      title: `Primary lane: ${topDestination.label}`,
      description: `${topDestination.sharePct.toFixed(1)}% of shipping value flows to ${topDestination.label}. Negotiate dedicated carrier lane rates.`,
      metric: `${topDestination.sharePct.toFixed(0)}%`,
    });
  }

  if (kpis.grossProfit > 0 && kpis.grossMarginPct < 10 && kpis.revenue > 0) {
    insights.push({
      id: "thin-margin",
      severity: "warning",
      title: "Thin gross margin",
      description: `Account margin is ${kpis.grossMarginPct.toFixed(1)}%. Review carrier buy rates and fuel surcharges.`,
      metric: `${kpis.grossMarginPct.toFixed(1)}%`,
    });
  } else if (kpis.grossMarginPct >= 25 && kpis.revenue > 0) {
    insights.push({
      id: "high-margin",
      severity: "positive",
      title: "High-margin account",
      description: `Generating ${kpis.grossMarginPct.toFixed(1)}% gross margin (${fmt(kpis.grossProfit)} profit). Prioritize retention & SLA.`,
      metric: `${kpis.grossMarginPct.toFixed(1)}%`,
    });
  }

  if (insights.length === 0 && health.score >= 65) {
    insights.push({
      id: "healthy-account",
      severity: "positive",
      title: "Healthy, balanced relationship",
      description: "No operational or credit anomalies detected across shipments, invoices, or collections.",
    });
  }

  return insights.slice(0, 6);
}

export function buildCustomer360Analytics(input: {
  customer: {
    id: number;
    CompanyName: string;
    PersonName: string;
    Email: string;
    Phone: string;
    DocumentType: string;
    DocumentNumber: string;
    DocumentExpiry: string | null;
    Country: string;
    State: string;
    City: string;
    Zip: string;
    Address: string;
    ActiveStatus: string;
    currentBalance: unknown;
    creditLimit: unknown;
    createdAt: Date | string;
  };
  currency: string;
  period: PeriodBounds;
  sentShipments: ShipmentInput[];
  receivedShipments: ShipmentInput[];
  customerInvoices: InvoiceInput[];
  vendorCostByShipmentId: Map<number, number>;
  vendorCostByCustomerInvoiceNumber: Map<string, number>;
  payments: PaymentInput[];
  creditNotes: CreditNoteInput[];
  transactions: CustomerTxInput[];
  orgRank: number | null;
  orgCustomerCount: number;
  orgTotalRevenue: number;
  now?: Date;
}) {
  const now = input.now ?? new Date();
  const { period, customer } = input;

  const netBalance = round2(money(customer.currentBalance));
  // Repo ledger convention (src/lib/server/ledger.ts):
  // DEBIT (invoice) decrements balance (negative = customer owes us)
  // CREDIT (payment) increments balance (positive = advance/credit)
  const outstandingReceivable = netBalance < 0 ? round2(Math.abs(netBalance)) : 0;
  const creditBalance = netBalance > 0 ? round2(netBalance) : 0;
  const creditLimit = round2(Math.max(0, money(customer.creditLimit)));
  const creditUtilizationPct =
    creditLimit > 0 ? round2((outstandingReceivable / creditLimit) * 100) : 0;

  // Map invoice paid totals from PaymentAllocation + direct payments
  const paidByInvoiceId = new Map<number, number>();
  const invoiceIdByNumber = new Map<string, number>();
  for (const inv of input.customerInvoices) {
    invoiceIdByNumber.set(inv.invoiceNumber, inv.id);
    const allocSum = (inv.allocations ?? []).reduce((s, a) => s + money(a.amount), 0);
    paidByInvoiceId.set(inv.id, round2(allocSum));
  }

  for (const pay of input.payments) {
    if (pay.transactionType !== "INCOME" || !pay.invoice) continue;
    const invId = invoiceIdByNumber.get(pay.invoice);
    if (invId == null) continue;
    const allocs = pay.allocations ?? [];
    if (allocs.some((a) => a.invoiceId === invId)) continue;
    const elsewhere = allocs.reduce((s, a) => s + money(a.amount), 0);
    const unallocated = Math.max(0, round2(money(pay.amount) - elsewhere));
    if (unallocated > 0) {
      paidByInvoiceId.set(invId, round2((paidByInvoiceId.get(invId) ?? 0) + unallocated));
    }
  }

  // Enrich invoices with vendor cost, profit, paidAmount, dueAmount, ageDays
  const enrichedInvoicesAll = input.customerInvoices.map((inv) => {
    const totalAmount = round2(money(inv.totalAmount));
    const paidAmount = round2(Math.min(totalAmount, paidByInvoiceId.get(inv.id) ?? 0));
    const dueAmount =
      inv.status === "Cancelled"
        ? 0
        : inv.status === "Paid" && paidAmount === 0
        ? 0
        : round2(Math.max(0, totalAmount - paidAmount));
    const vendorCost =
      (inv.shipmentId != null ? input.vendorCostByShipmentId.get(inv.shipmentId) : undefined) ??
      input.vendorCostByCustomerInvoiceNumber.get(inv.invoiceNumber) ??
      0;
    const invDate = new Date(inv.invoiceDate);
    const ageDays = isNaN(invDate.getTime())
      ? 0
      : Math.max(0, Math.floor((now.getTime() - invDate.getTime()) / MS_PER_DAY));
    return {
      id: inv.id,
      invoiceNumber: inv.invoiceNumber,
      invoiceDate: new Date(inv.invoiceDate).toISOString(),
      trackingNumber: inv.trackingNumber,
      destination: inv.destination,
      destinationName: resolveCountryName(inv.destination),
      weight: round2(inv.weight || 0),
      status: inv.status,
      totalAmount,
      paidAmount,
      dueAmount,
      vendorCost: round2(vendorCost),
      profit: round2(totalAmount - vendorCost),
      currency: inv.currency || input.currency,
      shipmentId: inv.shipmentId,
      ageDays,
      isOverdue: inv.status !== "Cancelled" && dueAmount > 0.01 && ageDays > 30,
    };
  });

  // Shipments lookup maps
  const vendorCostForShipment = (s: ShipmentInput): number => {
    const byId = input.vendorCostByShipmentId.get(s.id);
    if (byId != null && byId > 0) return byId;
    if (s.invoiceNumber) {
      const byInv = input.vendorCostByCustomerInvoiceNumber.get(s.invoiceNumber);
      if (byInv != null && byInv > 0) return byInv;
    }
    const cosNum = money(s.cos);
    return cosNum > 0 ? cosNum : 0;
  };

  // Period-filtered datasets
  const periodSent = input.sentShipments.filter((s) =>
    inWindow(s.shipmentDate, period.from, period.to)
  );
  const periodReceived = input.receivedShipments.filter((s) =>
    inWindow(s.shipmentDate, period.from, period.to)
  );
  const prevSent = period.previousFrom && period.previousTo
    ? input.sentShipments.filter((s) =>
        inWindow(s.shipmentDate, period.previousFrom, period.previousTo!)
      )
    : [];

  const periodInvoices = enrichedInvoicesAll.filter(
    (inv) => inv.status !== "Cancelled" && inWindow(inv.invoiceDate, period.from, period.to)
  );
  const periodPayments = input.payments.filter(
    (p) => p.transactionType === "INCOME" && inWindow(p.date, period.from, period.to)
  );
  const prevPayments = period.previousFrom && period.previousTo
    ? input.payments.filter(
        (p) =>
          p.transactionType === "INCOME" &&
          inWindow(p.date, period.previousFrom, period.previousTo!)
      )
    : [];
  const periodCreditNotes = input.creditNotes.filter((cn) =>
    inWindow(cn.date, period.from, period.to)
  );

  // Core KPIs for selected period
  const sentRevenue = periodSent.reduce((s, sh) => s + money(sh.totalCost), 0);
  const invoiceRevenue = periodInvoices.reduce((s, inv) => s + inv.totalAmount, 0);
  const revenue = round2(Math.max(invoiceRevenue, sentRevenue));

  const costFromShipments = periodSent.reduce((s, sh) => s + vendorCostForShipment(sh), 0);
  const costFromInvoices = periodInvoices.reduce((s, inv) => s + inv.vendorCost, 0);
  const cost = round2(costFromInvoices > 0 ? costFromInvoices : costFromShipments);
  const grossProfit = round2(cost > 0 ? revenue - cost : 0);
  const grossMarginPct = revenue > 0 && cost > 0 ? round2((grossProfit / revenue) * 100) : 0;

  const avgOrderValue =
    periodSent.length > 0
      ? round2(sentRevenue / periodSent.length)
      : periodInvoices.length > 0
      ? round2(invoiceRevenue / periodInvoices.length)
      : 0;

  const totalWeightKg = round2(
    periodSent.reduce((s, sh) => s + (sh.totalWeight || sh.weight || 0), 0)
  );
  const avgWeightKg = periodSent.length > 0 ? round2(totalWeightKg / periodSent.length) : 0;

  let deliveredCount = 0;
  let inTransitCount = 0;
  let exceptionCount = 0;
  for (const sh of periodSent) {
    const b = classifyDeliveryBucket(sh.deliveryStatus || sh.trackingStatus);
    if (b === "delivered") deliveredCount += 1;
    else if (b === "in_transit") inTransitCount += 1;
    else if (b === "exception") exceptionCount += 1;
  }
  const deliveryRatePct =
    periodSent.length > 0 ? round2((deliveredCount / periodSent.length) * 100) : 0;

  const totalCollected = round2(periodPayments.reduce((s, p) => s + money(p.amount), 0));
  const collectionRatePct =
    invoiceRevenue > 0
      ? round2(Math.min(100, (totalCollected / invoiceRevenue) * 100))
      : outstandingReceivable === 0
      ? 100
      : 0;

  const creditNotesCredit = round2(
    periodCreditNotes
      .filter((cn) => cn.type !== "DEBIT")
      .reduce((s, cn) => s + Math.abs(money(cn.amount)), 0)
  );
  const creditNotesDebit = round2(
    periodCreditNotes
      .filter((cn) => cn.type === "DEBIT")
      .reduce((s, cn) => s + Math.abs(money(cn.amount)), 0)
  );

  // Previous period deltas
  const prevRevenue = round2(prevSent.reduce((s, sh) => s + money(sh.totalCost), 0));
  const prevCost = round2(prevSent.reduce((s, sh) => s + vendorCostForShipment(sh), 0));
  const prevProfit = round2(prevCost > 0 ? prevRevenue - prevCost : 0);
  const prevAov = prevSent.length > 0 ? round2(prevRevenue / prevSent.length) : 0;
  const prevCollected = round2(prevPayments.reduce((s, p) => s + money(p.amount), 0));

  const deltas: Customer360Deltas = {
    revenuePct: period.previousFrom ? pctDelta(revenue, prevRevenue) : null,
    shipmentsPct: period.previousFrom ? pctDelta(periodSent.length, prevSent.length) : null,
    profitPct: period.previousFrom && prevCost > 0 ? pctDelta(grossProfit, prevProfit) : null,
    avgOrderValuePct: period.previousFrom ? pctDelta(avgOrderValue, prevAov) : null,
    collectedPct: period.previousFrom ? pctDelta(totalCollected, prevCollected) : null,
  };

  // Average days to pay (from paid invoices with payments linked)
  const paymentDateByInvoice = new Map<string, number>();
  for (const pay of input.payments) {
    if (pay.transactionType !== "INCOME" || !pay.invoice) continue;
    const t = new Date(pay.date).getTime();
    if (!isNaN(t)) {
      const prev = paymentDateByInvoice.get(pay.invoice);
      if (prev == null || t > prev) paymentDateByInvoice.set(pay.invoice, t);
    }
  }
  const daysToPaySamples: number[] = [];
  for (const inv of enrichedInvoicesAll) {
    if (inv.status !== "Paid") continue;
    const payTime = paymentDateByInvoice.get(inv.invoiceNumber);
    const invTime = new Date(inv.invoiceDate).getTime();
    if (payTime != null && !isNaN(invTime) && payTime >= invTime) {
      daysToPaySamples.push(Math.round((payTime - invTime) / MS_PER_DAY));
    }
  }
  const avgDaysToPay =
    daysToPaySamples.length > 0
      ? round2(daysToPaySamples.reduce((s, d) => s + d, 0) / daysToPaySamples.length)
      : null;

  // All-time recency, cadence & lifetime metrics
  const sortedAllSent = [...input.sentShipments].sort(
    (a, b) => new Date(b.shipmentDate).getTime() - new Date(a.shipmentDate).getTime()
  );
  const lastShipmentDate = sortedAllSent[0] ? new Date(sortedAllSent[0].shipmentDate) : null;
  const firstShipmentDate = sortedAllSent[sortedAllSent.length - 1]
    ? new Date(sortedAllSent[sortedAllSent.length - 1].shipmentDate)
    : null;
  const daysSinceLastShipment =
    lastShipmentDate && !isNaN(lastShipmentDate.getTime())
      ? Math.max(0, Math.floor((now.getTime() - lastShipmentDate.getTime()) / MS_PER_DAY))
      : null;

  let avgOrderCadenceDays: number | null = null;
  let nextExpectedOrderDate: string | null = null;
  if (sortedAllSent.length >= 2 && lastShipmentDate && firstShipmentDate) {
    const spanDays = Math.max(
      1,
      (lastShipmentDate.getTime() - firstShipmentDate.getTime()) / MS_PER_DAY
    );
    avgOrderCadenceDays = round2(spanDays / (sortedAllSent.length - 1));
    nextExpectedOrderDate = new Date(
      lastShipmentDate.getTime() + avgOrderCadenceDays * MS_PER_DAY
    ).toISOString();
  }

  const allTimeRevenue = round2(
    input.sentShipments.reduce((s, sh) => s + money(sh.totalCost), 0)
  );
  const revenueSharePct =
    input.orgTotalRevenue > 0
      ? round2((allTimeRevenue / input.orgTotalRevenue) * 100)
      : 0;

  const uniqueDestinationsSet = new Set(
    periodSent.map((s) => resolveCountryName(s.destination)).filter(Boolean)
  );
  const uniqueRecipientsSet = new Set(
    periodSent.map((s) => (s.recipientName || "").trim()).filter(Boolean)
  );
  const activeDaysSet = new Set(
    periodSent
      .map((s) => new Date(s.shipmentDate))
      .filter((d) => !isNaN(d.getTime()))
      .map((d) => d.toISOString().slice(0, 10))
  );

  // AR Aging across ALL open customer invoices (always live snapshot)
  const aging = buildAgingBuckets(enrichedInvoicesAll, now);

  // Monthly Time Series
  const seriesMap = new Map<string, TimeSeriesPoint>();
  // Pre-seed months for continuous chart axis when period has bounds
  if (period.from) {
    const cursor = new Date(period.from.getFullYear(), period.from.getMonth(), 1);
    const endMonth = new Date(period.to.getFullYear(), period.to.getMonth(), 1);
    let safety = 0;
    while (cursor <= endMonth && safety < 36) {
      const k = toMonthKey(cursor);
      seriesMap.set(k, {
        key: k,
        label: formatMonthLabel(k),
        revenue: 0,
        cost: 0,
        profit: 0,
        shipments: 0,
        weight: 0,
        collected: 0,
      });
      cursor.setMonth(cursor.getMonth() + 1);
      safety += 1;
    }
  }
  const ensurePoint = (dateVal: Date | string): TimeSeriesPoint | null => {
    const d = new Date(dateVal);
    if (isNaN(d.getTime())) return null;
    const k = toMonthKey(d);
    let pt = seriesMap.get(k);
    if (!pt) {
      pt = {
        key: k,
        label: formatMonthLabel(k),
        revenue: 0,
        cost: 0,
        profit: 0,
        shipments: 0,
        weight: 0,
        collected: 0,
      };
      seriesMap.set(k, pt);
    }
    return pt;
  };
  for (const sh of periodSent) {
    const pt = ensurePoint(sh.shipmentDate);
    if (!pt) continue;
    const rev = money(sh.totalCost);
    const c = vendorCostForShipment(sh);
    pt.revenue += rev;
    pt.cost += c;
    pt.profit += c > 0 ? rev - c : 0;
    pt.shipments += 1;
    pt.weight += sh.totalWeight || sh.weight || 0;
  }
  for (const pay of periodPayments) {
    const pt = ensurePoint(pay.date);
    if (!pt) continue;
    pt.collected += money(pay.amount);
  }
  const timeSeries = Array.from(seriesMap.values())
    .sort((a, b) => a.key.localeCompare(b.key))
    .map((pt) => ({
      ...pt,
      revenue: round2(pt.revenue),
      cost: round2(pt.cost),
      profit: round2(pt.profit),
      weight: round2(pt.weight),
      collected: round2(pt.collected),
    }));

  // Breakdowns
  const destinations = buildBreakdown(
    periodSent.map((s) => ({
      key: (s.destination || "UNK").toUpperCase(),
      label: resolveCountryName(s.destination),
      value: money(s.totalCost),
      weight: s.totalWeight || s.weight || 0,
    }))
  );
  const serviceModes = buildBreakdown(
    periodSent.map((s) => ({
      key: s.serviceMode || s.shippingMode || "Unspecified",
      label: s.serviceMode || s.shippingMode || "Unspecified",
      value: money(s.totalCost),
      weight: s.totalWeight || s.weight || 0,
    }))
  );
  const packagingTypes = buildBreakdown(
    periodSent.map((s) => ({
      key: s.packaging || "Standard",
      label: s.packaging || "Standard",
      value: money(s.totalCost),
      weight: s.totalWeight || s.weight || 0,
    }))
  );
  const vendors = buildBreakdown(
    periodSent.map((s) => ({
      key: s.vendor || "Unassigned",
      label: s.vendor || "Unassigned",
      value: money(s.totalCost),
      weight: s.totalWeight || s.weight || 0,
    }))
  );
  const deliveryStatuses = buildBreakdown(
    periodSent.map((s) => ({
      key: s.deliveryStatus || s.trackingStatus || "Pending",
      label: s.deliveryStatus || s.trackingStatus || "Pending",
      value: money(s.totalCost),
      weight: s.totalWeight || s.weight || 0,
    }))
  );
  const invoiceStatuses = buildBreakdown(
    periodInvoices.map((inv) => ({
      key: inv.status || "Unpaid",
      label: inv.status || "Unpaid",
      value: inv.totalAmount,
      weight: inv.weight,
    }))
  );
  const paymentModes = buildBreakdown(
    periodPayments.map((p) => ({
      key: p.mode || "UNSPECIFIED",
      label: (p.mode || "UNSPECIFIED").replace(/_/g, " "),
      value: money(p.amount),
      weight: 0,
    }))
  );

  // Enriched Recipients list
  const recipientMap = new Map<
    string,
    { shipments: number; revenue: number; weight: number; destinations: Set<string>; lastTime: number }
  >();
  for (const s of input.sentShipments) {
    const name = (s.recipientName || "").trim();
    if (!name) continue;
    const t = new Date(s.shipmentDate).getTime();
    const dest = resolveCountryName(s.destination);
    const existing = recipientMap.get(name);
    if (existing) {
      existing.shipments += 1;
      existing.revenue += money(s.totalCost);
      existing.weight += s.totalWeight || s.weight || 0;
      if (dest) existing.destinations.add(dest);
      if (!isNaN(t) && t > existing.lastTime) existing.lastTime = t;
    } else {
      recipientMap.set(name, {
        shipments: 1,
        revenue: money(s.totalCost),
        weight: s.totalWeight || s.weight || 0,
        destinations: new Set(dest ? [dest] : []),
        lastTime: isNaN(t) ? 0 : t,
      });
    }
  }
  const topRecipients: RecipientMetric[] = Array.from(recipientMap.entries())
    .map(([name, v]) => ({
      name,
      shipments: v.shipments,
      revenue: round2(v.revenue),
      weight: round2(v.weight),
      destinations: Array.from(v.destinations),
      lastShippedAt: v.lastTime > 0 ? new Date(v.lastTime).toISOString() : null,
    }))
    .sort((a, b) => b.revenue - a.revenue || b.shipments - a.shipments);

  const kpis: Customer360Kpis = {
    sentShipments: periodSent.length,
    receivedShipments: periodReceived.length,
    totalShipments: periodSent.length + periodReceived.length,
    revenue,
    cost,
    grossProfit,
    grossMarginPct,
    avgOrderValue,
    totalWeightKg,
    avgWeightKg,
    deliveredCount,
    inTransitCount,
    exceptionCount,
    deliveryRatePct,
    totalCollected,
    collectionRatePct,
    outstandingReceivable,
    creditBalance,
    netBalance,
    creditLimit,
    creditUtilizationPct,
    creditNotesCredit,
    creditNotesDebit,
    uniqueDestinations: uniqueDestinationsSet.size,
    uniqueRecipients: uniqueRecipientsSet.size,
    activeDays: activeDaysSet.size,
    avgDaysToPay,
    orgRank: input.orgRank,
    orgCustomerCount: input.orgCustomerCount,
    revenueSharePct,
  };

  const docHealth = evaluateDocumentHealth(
    customer.DocumentType,
    customer.DocumentNumber,
    customer.DocumentExpiry,
    now
  );

  const health = computeCustomerHealth({
    allSentShipmentsCount: input.sentShipments.length,
    daysSinceLastShipment,
    periodShipments: periodSent.length,
    prevPeriodShipments: prevSent.length,
    revenueDeltaPct: deltas.revenuePct,
    collectionRatePct,
    creditUtilizationPct,
    creditLimit,
    overdueInvoiceCount: aging.overdueCount,
    overdueAmount: round2(
      aging.buckets.filter((b) => b.key !== "0-30").reduce((s, b) => s + b.amount, 0)
    ),
    deliveryRatePct,
    hasAnyRevenue: revenue > 0,
    totalRevenueAllTime: allTimeRevenue,
    orgRevenueSharePct: revenueSharePct,
    activeStatus: customer.ActiveStatus,
  });

  const overdueAmount = round2(
    aging.buckets.filter((b) => b.key !== "0-30").reduce((s, b) => s + b.amount, 0)
  );

  const insights = generateInsights({
    currency: input.currency,
    kpis,
    deltas,
    health,
    daysSinceLastShipment,
    overdueInvoiceCount: aging.overdueCount,
    overdueAmount,
    topDestination: destinations[0] ?? null,
    docHealth,
    activeStatus: customer.ActiveStatus,
  });

  return {
    customer: {
      id: customer.id,
      CompanyName: customer.CompanyName,
      PersonName: customer.PersonName,
      Email: customer.Email,
      Phone: customer.Phone,
      DocumentType: customer.DocumentType,
      DocumentNumber: customer.DocumentNumber,
      DocumentExpiry: customer.DocumentExpiry,
      Country: customer.Country,
      CountryName: resolveCountryName(customer.Country),
      State: customer.State,
      City: customer.City,
      Zip: customer.Zip,
      Address: customer.Address,
      ActiveStatus: customer.ActiveStatus,
      currentBalance: netBalance,
      creditLimit,
      createdAt: new Date(customer.createdAt).toISOString(),
      documentHealth: docHealth,
    },
    period: {
      key: period.key,
      label: period.label,
      from: period.from ? period.from.toISOString() : null,
      to: period.to.toISOString(),
    },
    lifetime: {
      totalSentShipments: input.sentShipments.length,
      totalReceivedShipments: input.receivedShipments.length,
      totalRevenue: allTimeRevenue,
      firstShipmentDate: firstShipmentDate ? firstShipmentDate.toISOString() : null,
      lastShipmentDate: lastShipmentDate ? lastShipmentDate.toISOString() : null,
      daysSinceLastShipment,
      avgOrderCadenceDays,
      nextExpectedOrderDate,
      lastPaymentDate: input.payments[0] ? new Date(input.payments[0].date).toISOString() : null,
      lastPaymentAmount: input.payments[0] ? round2(money(input.payments[0].amount)) : null,
    },
    health,
    kpis,
    deltas,
    timeSeries,
    breakdowns: {
      destinations,
      serviceModes,
      packagingTypes,
      vendors,
      deliveryStatuses,
      invoiceStatuses,
      paymentModes,
    },
    aging: {
      ...aging,
      overdueAmount,
    },
    insights,
    recipients: topRecipients,
    records: {
      sentShipments: periodSent.slice(0, 100).map((s) => ({
        id: s.id,
        trackingId: s.trackingId || s.referenceNumber,
        invoiceNumber: s.invoiceNumber,
        recipientName: s.recipientName,
        destination: s.destination,
        destinationName: resolveCountryName(s.destination),
        vendor: s.vendor || "—",
        serviceMode: s.serviceMode || s.shippingMode || "—",
        packaging: s.packaging || "—",
        weight: round2(s.totalWeight || s.weight || 0),
        totalPackages: s.totalPackages || s.amount || 1,
        totalCost: round2(money(s.totalCost)),
        vendorCost: round2(vendorCostForShipment(s)),
        shipmentDate: new Date(s.shipmentDate).toISOString(),
        deliveryStatus: s.deliveryStatus || s.trackingStatus || "Pending",
        invoiceStatus: s.invoiceStatus || "Unpaid",
      })),
      receivedShipments: periodReceived.slice(0, 100).map((s) => ({
        id: s.id,
        trackingId: s.trackingId || s.referenceNumber,
        invoiceNumber: s.invoiceNumber,
        senderName: s.senderName,
        destination: s.destination,
        destinationName: resolveCountryName(s.destination),
        vendor: s.vendor || "—",
        serviceMode: s.serviceMode || s.shippingMode || "—",
        packaging: s.packaging || "—",
        weight: round2(s.totalWeight || s.weight || 0),
        totalPackages: s.totalPackages || s.amount || 1,
        totalCost: round2(money(s.totalCost)),
        shipmentDate: new Date(s.shipmentDate).toISOString(),
        deliveryStatus: s.deliveryStatus || s.trackingStatus || "Pending",
        invoiceStatus: s.invoiceStatus || "Unpaid",
      })),
      invoices: enrichedInvoicesAll.slice(0, 150),
      payments: input.payments.slice(0, 100).map((p) => ({
        id: p.id,
        date: new Date(p.date).toISOString(),
        amount: round2(money(p.amount)),
        mode: p.mode || "UNSPECIFIED",
        reference: p.reference,
        invoice: p.invoice,
        description: p.description,
        category: p.category,
      })),
      creditNotes: input.creditNotes.slice(0, 50).map((cn) => ({
        id: cn.id,
        creditNoteNumber: cn.creditNoteNumber,
        type: cn.type,
        amount: round2(money(cn.amount)),
        date: new Date(cn.date).toISOString(),
        description: cn.description,
        currency: cn.currency || input.currency,
      })),
      transactions: input.transactions.slice(0, 100).map((tx) => ({
        id: tx.id,
        type: tx.type,
        amount: round2(money(tx.amount)),
        description: tx.description,
        reference: tx.reference,
        invoice: tx.invoice,
        previousBalance: round2(money(tx.previousBalance)),
        newBalance: round2(money(tx.newBalance)),
        createdAt: new Date(tx.createdAt).toISOString(),
      })),
    },
  };
}
