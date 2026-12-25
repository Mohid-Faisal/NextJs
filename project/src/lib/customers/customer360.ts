import {
  MS_PER_DAY,
  ageInDays,
  buildShipmentBreakdown,
  clamp,
  classifyDeliveryBucket,
  computeGrossMargin,
  computeInvoiceSettlement,
  computePaidByInvoiceId,
  computeWeightedScore,
  createInsightCollector,
  daysBetween,
  fmtCurrencyInt,
  inDateWindow,
  makeHealthFactor,
  money,
  monthKey,
  monthLabel,
  pctDelta as calcPctDelta,
  resolveCountryName,
  round2,
  scoreToHealthTier,
  shareOf,
  sumBy,
  toDate,
  toIsoString,
  type BreakdownItem,
  type HealthFactor,
  type InsightItem,
} from "@/lib/analytics/shared360";

export { classifyDeliveryBucket, resolveCountryName, round2 };
export type { BreakdownItem, HealthFactor, InsightItem };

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

export interface AgingBucket {
  key: "0-30" | "31-60" | "61-90" | "90+";
  label: string;
  count: number;
  amount: number;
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

const ALLOWED_PERIODS: readonly Customer360Period[] = [
  "30d",
  "90d",
  "6m",
  "12m",
  "ytd",
  "all",
  "custom",
];

const AGING_DEFS: ReadonlyArray<{
  key: AgingBucket["key"];
  label: string;
  min: number;
  max: number;
}> = [
  { key: "0-30", label: "0–30 Days", min: 0, max: 30 },
  { key: "31-60", label: "31–60 Days", min: 31, max: 60 },
  { key: "61-90", label: "61–90 Days", min: 61, max: 90 },
  { key: "90+", label: "90+ Days", min: 91, max: Infinity },
];

export function resolveStateName(
  countryCode: string | null | undefined,
  stateCode: string | null | undefined
): string {
  void countryCode;
  return (stateCode || "").trim();
}

export function pctDelta(current: number, previous: number): number | null {
  return calcPctDelta(current, previous, true);
}

function buildWindowBounds(
  key: Customer360Period,
  label: string,
  from: Date,
  to: Date
): PeriodBounds {
  const spanMs = Math.max(MS_PER_DAY, to.getTime() - from.getTime());
  const previousTo = new Date(from.getTime() - 1);
  return {
    key,
    label,
    from,
    to,
    previousFrom: new Date(previousTo.getTime() - spanMs),
    previousTo,
  };
}

export function resolvePeriodBounds(
  periodRaw: string | null | undefined,
  customFrom?: string | null,
  customTo?: string | null,
  now: Date = new Date()
): PeriodBounds {
  const key: Customer360Period = ALLOWED_PERIODS.includes(periodRaw as Customer360Period)
    ? (periodRaw as Customer360Period)
    : "12m";
  const end = new Date(now);
  end.setHours(23, 59, 59, 999);

  if (key === "all") {
    return { key, label: "All Time", from: null, to: end, previousFrom: null, previousTo: null };
  }

  if (key === "custom") {
    const f = toDate(customFrom);
    const t = customTo ? toDate(customTo) : new Date(end);
    if (f && t && f <= t) {
      f.setHours(0, 0, 0, 0);
      t.setHours(23, 59, 59, 999);
      return buildWindowBounds(key, "Custom Range", f, t);
    }
  }

  const presets: Record<string, [Date, string]> = {
    "30d": [new Date(end.getTime() - 29 * MS_PER_DAY), "Last 30 Days"],
    "90d": [new Date(end.getTime() - 89 * MS_PER_DAY), "Last 90 Days"],
    "6m": [new Date(end.getFullYear(), end.getMonth() - 5, 1), "Last 6 Months"],
    ytd: [new Date(end.getFullYear(), 0, 1), "Year to Date"],
  };
  const [from, label] = presets[key] ?? [
    new Date(end.getFullYear(), end.getMonth() - 11, 1),
    "Last 12 Months",
  ];
  from.setHours(0, 0, 0, 0);
  return buildWindowBounds(key, label, from, end);
}

export function evaluateDocumentHealth(
  docType: string | null | undefined,
  docNumber: string | null | undefined,
  docExpiry: string | null | undefined,
  now: Date = new Date()
): DocumentHealth {
  if (!(docType || "").trim() && !(docNumber || "").trim()) {
    return { status: "missing", label: "Missing KYC", daysRemaining: null, expiryDate: null };
  }
  if (!docExpiry?.trim()) {
    return { status: "no_expiry", label: "No Expiry Recorded", daysRemaining: null, expiryDate: null };
  }
  const parsed = toDate(docExpiry);
  if (!parsed) {
    return { status: "no_expiry", label: docExpiry, daysRemaining: null, expiryDate: docExpiry };
  }
  const diffDays = daysBetween(now, parsed, { round: "ceil" })!;
  const expiryDate = parsed.toISOString();
  if (diffDays < 0) {
    return { status: "expired", label: `Expired ${Math.abs(diffDays)}d ago`, daysRemaining: diffDays, expiryDate };
  }
  if (diffDays <= 30) {
    return { status: "expiring_soon", label: `Expiring in ${diffDays}d`, daysRemaining: diffDays, expiryDate };
  }
  return { status: "valid", label: "Verified", daysRemaining: diffDays, expiryDate };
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
  const totals = new Map<AgingBucket["key"], { count: number; amount: number }>(
    AGING_DEFS.map((d) => [d.key, { count: 0, amount: 0 }])
  );
  let totalOpen = 0;
  let overdueCount = 0;

  for (const inv of invoices) {
    if (inv.status === "Cancelled" || inv.dueAmount <= 0.01) continue;
    const ageDays = ageInDays(inv.invoiceDate, now);
    const def = AGING_DEFS.find((d) => ageDays >= d.min && ageDays <= d.max) ?? AGING_DEFS[3];
    const entry = totals.get(def.key)!;
    entry.count += 1;
    entry.amount += inv.dueAmount;
    totalOpen += inv.dueAmount;
    if (ageDays > 30) overdueCount += 1;
  }

  return {
    buckets: AGING_DEFS.map((d) => {
      const e = totals.get(d.key)!;
      return {
        key: d.key,
        label: d.label,
        count: e.count,
        amount: round2(e.amount),
        sharePct: shareOf(e.amount, totalOpen),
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
    daysSinceLastShipment: days,
    periodShipments,
    revenueDeltaPct: revDelta,
    collectionRatePct,
    creditUtilizationPct: creditUtil,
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
        makeHealthFactor("recency", "Recency", 50, 25, "No shipments dispatched yet"),
        makeHealthFactor("momentum", "Revenue Momentum", 50, 25, "Awaiting first order activity"),
        makeHealthFactor("payment", "Payment Discipline", 100, 25, "Clean balance — no overdue invoices"),
        makeHealthFactor("reliability", "Delivery Reliability", 50, 15, "No delivery history recorded yet"),
        makeHealthFactor(
          "credit",
          "Credit Headroom",
          100,
          10,
          creditLimit > 0 ? "0% credit limit utilized" : "No credit limit cap set"
        ),
      ],
    };
  }

  const [recencyScore, recencyDetail]: [number, string] =
    days == null
      ? [30, "No recent shipment date"]
      : days <= 14
        ? [100, `Last shipped ${days}d ago`]
        : days <= 30
          ? [88, `Last shipped ${days}d ago`]
          : days <= 60
            ? [65, `${days}d since last shipment`]
            : days <= 90
              ? [40, `${days}d quiet — follow up`]
              : [15, `Dormant for ${days}d`];

  const [momentumScore, momentumDetail]: [number, string] =
    revDelta != null
      ? revDelta >= 20
        ? [100, `Revenue up +${revDelta}% vs prior period`]
        : revDelta >= 0
          ? [82, `Steady growth (+${revDelta}%)`]
          : revDelta >= -20
            ? [58, `Mild dip (${revDelta}%) vs prior period`]
            : [28, `Sharp drop (${revDelta}%) vs prior period`]
      : periodShipments === 0
        ? [25, "No orders in selected period"]
        : [65, `${periodShipments} shipments in selected period`];

  const basePay = clamp(Math.round(collectionRatePct), 0, 100);
  const paymentScore =
    overdueInvoiceCount > 0 ? Math.max(10, basePay - Math.min(40, overdueInvoiceCount * 10)) : basePay;
  const paymentDetail =
    overdueInvoiceCount > 0
      ? `${overdueInvoiceCount} invoice${overdueInvoiceCount === 1 ? "" : "s"} overdue · ${round2(collectionRatePct)}% collected`
      : `${round2(collectionRatePct)}% of invoiced value collected`;

  const reliabilityScore = clamp(Math.round(deliveryRatePct || 85), 20, 100);
  const reliabilityDetail = `${round2(deliveryRatePct)}% delivered successfully`;

  const [creditScore, creditDetail]: [number, string] =
    creditLimit <= 0
      ? [95, "No credit cap configured"]
      : creditUtil <= 50
        ? [100, `${round2(creditUtil)}% of credit limit used`]
        : creditUtil <= 80
          ? [70, `${round2(creditUtil)}% of credit limit used`]
          : creditUtil <= 100
            ? [35, `High utilization (${round2(creditUtil)}%)`]
            : [5, `Over credit limit (${round2(creditUtil)}%)`];

  const factors = [
    makeHealthFactor("recency", "Recency", recencyScore, 25, recencyDetail),
    makeHealthFactor("momentum", "Revenue Momentum", momentumScore, 25, momentumDetail),
    makeHealthFactor("payment", "Payment Discipline", paymentScore, 25, paymentDetail),
    makeHealthFactor("reliability", "Delivery Reliability", reliabilityScore, 15, reliabilityDetail),
    makeHealthFactor("credit", "Credit Headroom", creditScore, 10, creditDetail),
  ];

  const score = computeWeightedScore(factors, activeStatus === "Inactive" ? 45 : undefined);
  const tier = scoreToHealthTier(score);
  const churnRisk: "Low" | "Medium" | "High" =
    (days ?? 999) > 90 || score < 45 || activeStatus === "Inactive"
      ? "High"
      : (days ?? 0) > 45 || score < 65
        ? "Medium"
        : "Low";

  const segment: "VIP" | "Growth" | "Steady" | "At Risk" | "Dormant" | "New" =
    activeStatus === "Inactive" || (days ?? 0) > 120
      ? "Dormant"
      : orgRevenueSharePct >= 10 || (allSentShipmentsCount >= 20 && score >= 70)
        ? "VIP"
        : revDelta != null && revDelta >= 20 && periodShipments >= 2
          ? "Growth"
          : churnRisk === "High" || overdueInvoiceCount >= 3
            ? "At Risk"
            : allSentShipmentsCount <= 3 && (days ?? 999) <= 45
              ? "New"
              : "Steady";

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
    overdueInvoiceCount,
    overdueAmount,
    topDestination,
    docHealth,
    activeStatus,
  } = params;
  const fmt = (v: number) => fmtCurrencyInt(currency, v);
  const insights = createInsightCollector(6);

  if (activeStatus === "Inactive") {
    insights.add(
      "inactive-account",
      "critical",
      "Account marked Inactive",
      "Reactivate this profile before creating new shipments or extending credit terms."
    );
  }
  if (kpis.creditLimit > 0 && kpis.creditUtilizationPct >= 85) {
    const exceeded = kpis.creditUtilizationPct > 100;
    insights.add(
      "credit-limit",
      exceeded ? "critical" : "warning",
      exceeded ? "Credit limit exceeded" : "Approaching credit limit",
      `Receivable balance of ${fmt(kpis.outstandingReceivable)} uses ${kpis.creditUtilizationPct.toFixed(1)}% of the ${fmt(kpis.creditLimit)} credit limit.`,
      `${kpis.creditUtilizationPct.toFixed(0)}%`
    );
  }
  if (overdueInvoiceCount > 0) {
    insights.add(
      "overdue-invoices",
      overdueInvoiceCount >= 3 ? "critical" : "warning",
      `${overdueInvoiceCount} overdue invoice${overdueInvoiceCount === 1 ? "" : "s"} (>30d)`,
      `Follow up on ${fmt(overdueAmount)} in aged receivables to protect cash flow.`,
      fmt(overdueAmount)
    );
  }
  if (docHealth.status === "expired" || docHealth.status === "expiring_soon") {
    const expired = docHealth.status === "expired";
    insights.add(
      "kyc-expiry",
      expired ? "critical" : "warning",
      expired ? "KYC document expired" : "KYC document expiring soon",
      `Request renewed compliance documentation (${docHealth.label}).`
    );
  } else if (docHealth.status === "missing") {
    insights.add(
      "kyc-missing",
      "info",
      "Missing KYC documentation",
      "Add CNIC, Passport, NTN, or Tax ID details to complete compliance verification."
    );
  }
  if (deltas.revenuePct != null && kpis.revenue > 0 && deltas.revenuePct <= -20) {
    insights.add(
      "revenue-decline",
      "warning",
      "Revenue contraction detected",
      `Billing declined ${deltas.revenuePct}% vs the prior period. Schedule an account review to diagnose volume shift.`,
      `${deltas.revenuePct}%`
    );
  }
  if (topDestination && topDestination.sharePct >= 45 && kpis.sentShipments >= 3) {
    insights.add(
      "lane-concentration",
      "info",
      `Primary lane: ${topDestination.label}`,
      `${topDestination.sharePct.toFixed(1)}% of shipping value flows to ${topDestination.label}. Negotiate dedicated carrier lane rates.`,
      `${topDestination.sharePct.toFixed(0)}%`
    );
  }
  if (kpis.grossProfit > 0 && kpis.grossMarginPct < 10 && kpis.revenue > 0) {
    insights.add(
      "thin-margin",
      "warning",
      "Thin gross margin",
      `Account margin is ${kpis.grossMarginPct.toFixed(1)}%. Review carrier buy rates and fuel surcharges.`,
      `${kpis.grossMarginPct.toFixed(1)}%`
    );
  } else if (kpis.grossMarginPct >= 25 && kpis.revenue > 0) {
    insights.add(
      "high-margin",
      "positive",
      "High-margin account",
      `Generating ${kpis.grossMarginPct.toFixed(1)}% gross margin (${fmt(kpis.grossProfit)} profit). Prioritize retention & SLA.`,
      `${kpis.grossMarginPct.toFixed(1)}%`
    );
  }
  if (insights.length === 0 && health.score >= 65) {
    insights.add(
      "healthy-account",
      "positive",
      "Healthy, balanced relationship",
      "No operational or credit anomalies detected across shipments, invoices, or collections."
    );
  }
  return insights.list();
}

function mapBaseShipment(s: ShipmentInput) {
  return {
    id: s.id,
    trackingId: s.trackingId || s.referenceNumber,
    invoiceNumber: s.invoiceNumber,
    destination: s.destination,
    destinationName: resolveCountryName(s.destination),
    vendor: s.vendor || "—",
    serviceMode: s.serviceMode || s.shippingMode || "—",
    packaging: s.packaging || "—",
    weight: round2(s.totalWeight || s.weight || 0),
    totalPackages: s.totalPackages || s.amount || 1,
    totalCost: round2(money(s.totalCost)),
    shipmentDate: toIsoString(s.shipmentDate),
    deliveryStatus: s.deliveryStatus || s.trackingStatus || "Pending",
    invoiceStatus: s.invoiceStatus || "Unpaid",
  };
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

  // Ledger convention (src/lib/server/ledger.ts): negative = customer owes us; positive = credit
  const netBalance = round2(money(customer.currentBalance));
  const outstandingReceivable = netBalance < 0 ? round2(Math.abs(netBalance)) : 0;
  const creditBalance = netBalance > 0 ? round2(netBalance) : 0;
  const creditLimit = round2(Math.max(0, money(customer.creditLimit)));
  const creditUtilizationPct = shareOf(outstandingReceivable, creditLimit);

  const paidByInvoiceId = computePaidByInvoiceId(input.customerInvoices, input.payments, "INCOME");

  const enrichedInvoicesAll = input.customerInvoices.map((inv) => {
    const s = computeInvoiceSettlement(inv, paidByInvoiceId.get(inv.id) ?? 0, now);
    const vendorCost =
      (inv.shipmentId != null ? input.vendorCostByShipmentId.get(inv.shipmentId) : undefined) ??
      input.vendorCostByCustomerInvoiceNumber.get(inv.invoiceNumber) ??
      0;
    return {
      id: inv.id,
      invoiceNumber: inv.invoiceNumber,
      invoiceDate: toIsoString(inv.invoiceDate),
      trackingNumber: inv.trackingNumber,
      destination: inv.destination,
      destinationName: resolveCountryName(inv.destination),
      weight: round2(inv.weight || 0),
      status: inv.status,
      totalAmount: s.totalAmount,
      paidAmount: s.paidAmount,
      dueAmount: s.dueAmount,
      vendorCost: round2(vendorCost),
      profit: round2(s.totalAmount - vendorCost),
      currency: inv.currency || input.currency,
      shipmentId: inv.shipmentId,
      ageDays: s.ageDays,
      isOverdue: s.isOverdue,
    };
  });

  const vendorCostForShipment = (s: ShipmentInput): number => {
    const byId = input.vendorCostByShipmentId.get(s.id);
    if (byId != null && byId > 0) return byId;
    const byInv = s.invoiceNumber
      ? input.vendorCostByCustomerInvoiceNumber.get(s.invoiceNumber)
      : undefined;
    if (byInv != null && byInv > 0) return byInv;
    const cosNum = money(s.cos);
    return cosNum > 0 ? cosNum : 0;
  };

  // Period-filtered datasets
  const periodSent = input.sentShipments.filter((s) => inDateWindow(s.shipmentDate, period.from, period.to));
  const periodReceived = input.receivedShipments.filter((s) => inDateWindow(s.shipmentDate, period.from, period.to));
  const prevSent =
    period.previousFrom && period.previousTo
      ? input.sentShipments.filter((s) => inDateWindow(s.shipmentDate, period.previousFrom, period.previousTo!))
      : [];
  const periodInvoices = enrichedInvoicesAll.filter(
    (inv) => inv.status !== "Cancelled" && inDateWindow(inv.invoiceDate, period.from, period.to)
  );
  const periodPayments = input.payments.filter(
    (p) => p.transactionType === "INCOME" && inDateWindow(p.date, period.from, period.to)
  );
  const prevPayments =
    period.previousFrom && period.previousTo
      ? input.payments.filter(
          (p) => p.transactionType === "INCOME" && inDateWindow(p.date, period.previousFrom, period.previousTo!)
        )
      : [];
  const periodCreditNotes = input.creditNotes.filter((cn) => inDateWindow(cn.date, period.from, period.to));

  // Core KPIs
  const sentRevenue = sumBy(periodSent, (sh) => money(sh.totalCost));
  const invoiceRevenue = sumBy(periodInvoices, (inv) => inv.totalAmount);
  const revenue = round2(Math.max(invoiceRevenue, sentRevenue));
  const costFromInvoices = sumBy(periodInvoices, (inv) => inv.vendorCost);
  const cost = round2(
    costFromInvoices > 0 ? costFromInvoices : sumBy(periodSent, vendorCostForShipment)
  );
  const { grossProfit, grossMarginPct } = computeGrossMargin(revenue, cost);
  const avgOrderValue =
    periodSent.length > 0
      ? round2(sentRevenue / periodSent.length)
      : periodInvoices.length > 0
        ? round2(invoiceRevenue / periodInvoices.length)
        : 0;
  const totalWeightKg = round2(sumBy(periodSent, (sh) => sh.totalWeight || sh.weight || 0));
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
  const deliveryRatePct = shareOf(deliveredCount, periodSent.length);

  const totalCollected = round2(sumBy(periodPayments, (p) => money(p.amount)));
  const collectionRatePct =
    invoiceRevenue > 0
      ? round2(Math.min(100, (totalCollected / invoiceRevenue) * 100))
      : outstandingReceivable === 0
        ? 100
        : 0;

  const creditNotesCredit = round2(
    sumBy(periodCreditNotes, (cn) => (cn.type !== "DEBIT" ? Math.abs(money(cn.amount)) : 0))
  );
  const creditNotesDebit = round2(
    sumBy(periodCreditNotes, (cn) => (cn.type === "DEBIT" ? Math.abs(money(cn.amount)) : 0))
  );

  // Previous period deltas
  const prevRevenue = round2(sumBy(prevSent, (sh) => money(sh.totalCost)));
  const prevCost = round2(sumBy(prevSent, vendorCostForShipment));
  const prevProfit = round2(prevCost > 0 ? prevRevenue - prevCost : 0);
  const prevAov = prevSent.length > 0 ? round2(prevRevenue / prevSent.length) : 0;
  const prevCollected = round2(sumBy(prevPayments, (p) => money(p.amount)));

  const deltas: Customer360Deltas = {
    revenuePct: period.previousFrom ? pctDelta(revenue, prevRevenue) : null,
    shipmentsPct: period.previousFrom ? pctDelta(periodSent.length, prevSent.length) : null,
    profitPct: period.previousFrom && prevCost > 0 ? pctDelta(grossProfit, prevProfit) : null,
    avgOrderValuePct: period.previousFrom ? pctDelta(avgOrderValue, prevAov) : null,
    collectedPct: period.previousFrom ? pctDelta(totalCollected, prevCollected) : null,
  };

  // Average days to pay
  const paymentDateByInvoice = new Map<string, number>();
  for (const pay of input.payments) {
    if (pay.transactionType !== "INCOME" || !pay.invoice) continue;
    const d = toDate(pay.date);
    if (d && d.getTime() > (paymentDateByInvoice.get(pay.invoice) ?? -Infinity)) {
      paymentDateByInvoice.set(pay.invoice, d.getTime());
    }
  }
  const daysToPaySamples: number[] = [];
  for (const inv of enrichedInvoicesAll) {
    if (inv.status !== "Paid") continue;
    const payTime = paymentDateByInvoice.get(inv.invoiceNumber);
    const invDate = toDate(inv.invoiceDate);
    if (payTime != null && invDate && payTime >= invDate.getTime()) {
      daysToPaySamples.push(Math.round((payTime - invDate.getTime()) / MS_PER_DAY));
    }
  }
  const avgDaysToPay =
    daysToPaySamples.length > 0
      ? round2(sumBy(daysToPaySamples, (d) => d) / daysToPaySamples.length)
      : null;

  // All-time recency, cadence & lifetime metrics
  const sortedAllSent = [...input.sentShipments].sort(
    (a, b) => new Date(b.shipmentDate).getTime() - new Date(a.shipmentDate).getTime()
  );
  const lastShipmentDate = sortedAllSent[0] ? toDate(sortedAllSent[0].shipmentDate) : null;
  const firstShipmentDate = sortedAllSent.length
    ? toDate(sortedAllSent[sortedAllSent.length - 1].shipmentDate)
    : null;
  const daysSinceLastShipment = daysBetween(lastShipmentDate, now, { round: "floor", clampMinZero: true });

  let avgOrderCadenceDays: number | null = null;
  let nextExpectedOrderDate: string | null = null;
  if (sortedAllSent.length >= 2 && lastShipmentDate && firstShipmentDate) {
    const spanDays = Math.max(1, (lastShipmentDate.getTime() - firstShipmentDate.getTime()) / MS_PER_DAY);
    avgOrderCadenceDays = round2(spanDays / (sortedAllSent.length - 1));
    nextExpectedOrderDate = new Date(lastShipmentDate.getTime() + avgOrderCadenceDays * MS_PER_DAY).toISOString();
  }

  const allTimeRevenue = round2(sumBy(input.sentShipments, (sh) => money(sh.totalCost)));
  const revenueSharePct = shareOf(allTimeRevenue, input.orgTotalRevenue);

  const uniqueDestinations = new Set(periodSent.map((s) => resolveCountryName(s.destination)).filter(Boolean)).size;
  const uniqueRecipients = new Set(periodSent.map((s) => (s.recipientName || "").trim()).filter(Boolean)).size;
  const activeDays = new Set(
    periodSent.map((s) => toDate(s.shipmentDate)).filter((d): d is Date => d !== null).map((d) => d.toISOString().slice(0, 10))
  ).size;

  // AR Aging & Monthly Time Series
  const aging = buildAgingBuckets(enrichedInvoicesAll, now);
  const overdueAmount = round2(
    sumBy(aging.buckets, (b) => (b.key !== "0-30" ? b.amount : 0))
  );

  const seriesMap = new Map<string, TimeSeriesPoint>();
  const ensurePoint = (key: string): TimeSeriesPoint => {
    let pt = seriesMap.get(key);
    if (!pt) {
      pt = { key, label: monthLabel(key), revenue: 0, cost: 0, profit: 0, shipments: 0, weight: 0, collected: 0 };
      seriesMap.set(key, pt);
    }
    return pt;
  };
  if (period.from) {
    const cursor = new Date(period.from.getFullYear(), period.from.getMonth(), 1);
    const endMonth = new Date(period.to.getFullYear(), period.to.getMonth(), 1);
    for (let safety = 0; cursor <= endMonth && safety < 36; safety += 1) {
      ensurePoint(monthKey(cursor));
      cursor.setMonth(cursor.getMonth() + 1);
    }
  }
  for (const sh of periodSent) {
    const d = toDate(sh.shipmentDate);
    if (!d) continue;
    const pt = ensurePoint(monthKey(d));
    const rev = money(sh.totalCost);
    const c = vendorCostForShipment(sh);
    pt.revenue += rev;
    pt.cost += c;
    pt.profit += c > 0 ? rev - c : 0;
    pt.shipments += 1;
    pt.weight += sh.totalWeight || sh.weight || 0;
  }
  for (const pay of periodPayments) {
    const d = toDate(pay.date);
    if (d) ensurePoint(monthKey(d)).collected += money(pay.amount);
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
  const shipBreak = (getKey: (s: ShipmentInput) => [string, string?]) =>
    buildShipmentBreakdown(periodSent, (s) => {
      const [key, label] = getKey(s);
      return { key, label, value: money(s.totalCost), weight: s.totalWeight || s.weight || 0 };
    });

  const destinations = shipBreak((s) => [(s.destination || "UNK").toUpperCase(), resolveCountryName(s.destination)]);
  const serviceModes = shipBreak((s) => [s.serviceMode || s.shippingMode || "Unspecified"]);
  const packagingTypes = shipBreak((s) => [s.packaging || "Standard"]);
  const vendors = shipBreak((s) => [s.vendor || "Unassigned"]);
  const deliveryStatuses = shipBreak((s) => [s.deliveryStatus || s.trackingStatus || "Pending"]);
  const invoiceStatuses = buildShipmentBreakdown(periodInvoices, (inv) => ({
    key: inv.status || "Unpaid",
    value: inv.totalAmount,
    weight: inv.weight,
  }));
  const paymentModes = buildShipmentBreakdown(periodPayments, (p) => {
    const key = p.mode || "UNSPECIFIED";
    return { key, label: key.replace(/_/g, " "), value: money(p.amount) };
  });

  // Top Recipients (all-time)
  const recipientMap = new Map<
    string,
    { shipments: number; revenue: number; weight: number; destinations: Set<string>; lastTime: number }
  >();
  for (const s of input.sentShipments) {
    const name = (s.recipientName || "").trim();
    if (!name) continue;
    const t = toDate(s.shipmentDate)?.getTime() ?? 0;
    const dest = resolveCountryName(s.destination);
    const entry = recipientMap.get(name);
    if (entry) {
      entry.shipments += 1;
      entry.revenue += money(s.totalCost);
      entry.weight += s.totalWeight || s.weight || 0;
      if (dest) entry.destinations.add(dest);
      if (t > entry.lastTime) entry.lastTime = t;
    } else {
      recipientMap.set(name, {
        shipments: 1,
        revenue: money(s.totalCost),
        weight: s.totalWeight || s.weight || 0,
        destinations: new Set(dest ? [dest] : []),
        lastTime: t,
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
    uniqueDestinations,
    uniqueRecipients,
    activeDays,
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
    overdueAmount,
    deliveryRatePct,
    hasAnyRevenue: revenue > 0,
    totalRevenueAllTime: allTimeRevenue,
    orgRevenueSharePct: revenueSharePct,
    activeStatus: customer.ActiveStatus,
  });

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
      createdAt: toIsoString(customer.createdAt),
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
      lastPaymentDate: input.payments[0] ? toIsoString(input.payments[0].date) : null,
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
    aging: { ...aging, overdueAmount },
    insights,
    recipients: topRecipients,
    records: {
      sentShipments: periodSent.map((s) => ({
        ...mapBaseShipment(s),
        recipientName: s.recipientName,
        vendorCost: round2(vendorCostForShipment(s)),
      })),
      receivedShipments: periodReceived.map((s) => ({
        ...mapBaseShipment(s),
        senderName: s.senderName,
      })),
      invoices: enrichedInvoicesAll,
      payments: input.payments.map((p) => ({
        id: p.id,
        date: toIsoString(p.date),
        amount: round2(money(p.amount)),
        mode: p.mode || "UNSPECIFIED",
        reference: p.reference,
        invoice: p.invoice,
        description: p.description,
        category: p.category,
      })),
      creditNotes: input.creditNotes.map((cn) => ({
        id: cn.id,
        creditNoteNumber: cn.creditNoteNumber,
        type: cn.type,
        amount: round2(money(cn.amount)),
        date: toIsoString(cn.date),
        description: cn.description,
        currency: cn.currency || input.currency,
      })),
      transactions: input.transactions.map((tx) => ({
        id: tx.id,
        type: tx.type,
        amount: round2(money(tx.amount)),
        description: tx.description,
        reference: tx.reference,
        invoice: tx.invoice,
        previousBalance: round2(money(tx.previousBalance)),
        newBalance: round2(money(tx.newBalance)),
        createdAt: toIsoString(tx.createdAt),
      })),
    },
  };
}
