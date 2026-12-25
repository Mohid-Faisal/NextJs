import {
  MS_PER_DAY,
  MS_PER_HOUR,
  ageInDays,
  computeGrossMargin,
  computeInvoiceSettlement,
  computePaidByInvoiceId,
  computeWeightedScore,
  createInsightCollector,
  findInvoiceByProfile,
  fmtCurrencyInt,
  isDeliveredStatus,
  isExceptionStatus,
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
  type HealthFactor,
  type InsightItem,
} from "@/lib/analytics/shared360";

export { resolveCountryName, round2 };
export type { HealthFactor };
export type ShipmentInsight = InsightItem;

export interface TrackingEvent {
  status: string;
  timestamp: string;
  description?: string;
  location?: string;
}

export interface ParsedPackage {
  index: number;
  description: string;
  quantity: number;
  weight: number;
  length: number;
  width: number;
  height: number;
  volWeight: number;
  cbm: number;
  declaredValue: number;
  hsCode: string;
}

export interface ChargeComponent {
  key: string;
  label: string;
  amount: number;
  sharePct: number;
}

export interface BenchmarkMetric {
  label: string;
  sampleSize: number;
  avgCost: number;
  avgWeightKg: number;
  avgRevPerKg: number;
  avgMarginPct: number;
  avgTransitDays: number | null;
}

export interface MilestoneStep {
  status: string;
  state: "completed" | "current" | "pending";
  timestamp: string | null;
  location: string | null;
  dwellHoursFromPrev: number | null;
}

export interface ShipmentInput360 {
  id: number;
  trackingId: string | null;
  invoiceNumber: string | null;
  referenceNumber: string;
  agency: string | null;
  office: string | null;
  senderName: string;
  senderAddress: string;
  recipientName: string;
  recipientAddress: string;
  destination: string;
  deliveryTime: string | null;
  invoiceStatus: string | null;
  deliveryStatus: string | null;
  trackingStatus: string | null;
  trackingStatusHistory: unknown;
  shippingMode: string | null;
  packaging: string | null;
  vendor: string | null;
  serviceMode: string | null;
  amount: number;
  packageDescription: string | null;
  weight: number;
  length: number;
  width: number;
  height: number;
  weightVol: number;
  fixedCharge: unknown;
  decValue: unknown;
  price: unknown;
  discount: unknown;
  fuelSurcharge: unknown;
  insurance: unknown;
  customs: unknown;
  tax: unknown;
  declaredValue: unknown;
  reissue: unknown;
  profitPercentage: number;
  cos: unknown;
  totalCost: unknown;
  subtotal: unknown;
  manualRate: boolean;
  totalPackages: number;
  totalWeight: number;
  totalWeightVol: number;
  shipmentDate: Date | string;
  packages: unknown;
  createdAt: Date | string;
}

export interface PeerShipmentInput {
  id: number;
  trackingId: string | null;
  invoiceNumber: string | null;
  senderName: string;
  recipientName: string;
  destination: string;
  vendor: string | null;
  serviceMode: string | null;
  weight: number;
  totalWeight: number;
  totalCost: unknown;
  cos: unknown;
  deliveryStatus: string | null;
  trackingStatus: string | null;
  invoiceStatus: string | null;
  trackingStatusHistory: unknown;
  shipmentDate: Date | string;
}

export interface InvoiceInput360 {
  id: number;
  invoiceNumber: string;
  invoiceDate: Date | string;
  profile: string;
  status: string;
  totalAmount: unknown;
  currency: string;
  customerId: number | null;
  vendorId: number | null;
  allocations?: Array<{ amount: unknown; paymentId: number }>;
}

export interface PaymentInput360 {
  id: number;
  transactionType: string;
  date: Date | string;
  amount: unknown;
  mode: string | null;
  reference: string | null;
  invoice: string | null;
  description: string | null;
  allocations?: Array<{ invoiceId: number; amount: unknown }>;
}

export interface NoteInput360 {
  id: number;
  number: string;
  kind: "CREDIT_NOTE" | "DEBIT_NOTE";
  type: string;
  amount: unknown;
  date: Date | string;
  description: string | null;
  currency: string;
}

export const TRACKING_MILESTONES = [
  "Booked",
  "Picked Up",
  "In Transit",
  "Arrived at Destination",
  "Out for Delivery",
  "Delivered",
] as const;

export function pctDelta(current: number, benchmark: number): number | null {
  return calcPctDelta(current, benchmark, false);
}

export function parseTrackingHistory(raw: unknown): TrackingEvent[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (e): e is TrackingEvent =>
        e != null &&
        typeof e === "object" &&
        typeof (e as TrackingEvent).status === "string" &&
        typeof (e as TrackingEvent).timestamp === "string"
    )
    .map((e) => ({
      status: e.status,
      timestamp: e.timestamp,
      description: e.description || "",
      location: e.location || "",
    }))
    .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
}

function calcDimensions(l: number, w: number, h: number, rawVol = 0, cbmMultiplier = 1) {
  const positiveDims = l > 0 && w > 0 && h > 0;
  return {
    volWeight: rawVol > 0 ? round2(rawVol) : positiveDims ? round2((l * w * h) / 5000) : 0,
    cbm: positiveDims ? round2(((l * w * h) / 1_000_000) * cbmMultiplier) : 0,
  };
}

export function parsePackages(
  rawPackages: unknown,
  fallback: {
    description: string | null;
    quantity: number;
    weight: number;
    length: number;
    width: number;
    height: number;
    declaredValue: number;
  }
): ParsedPackage[] {
  let list: unknown[] = [];
  if (typeof rawPackages === "string") {
    try {
      const parsed = JSON.parse(rawPackages);
      if (Array.isArray(parsed)) list = parsed;
    } catch {
      list = [];
    }
  } else if (Array.isArray(rawPackages)) {
    list = rawPackages;
  }

  if (list.length === 0) {
    const l = Number(fallback.length) || 0;
    const w = Number(fallback.width) || 0;
    const h = Number(fallback.height) || 0;
    const { volWeight, cbm } = calcDimensions(l, w, h);
    return [
      {
        index: 1,
        description: fallback.description || "General Cargo",
        quantity: Math.max(1, Number(fallback.quantity) || 1),
        weight: round2(fallback.weight || 0),
        length: round2(l),
        width: round2(w),
        height: round2(h),
        volWeight,
        cbm,
        declaredValue: round2(fallback.declaredValue || 0),
        hsCode: "",
      },
    ];
  }

  return list.map((item, idx) => {
    const p = (item || {}) as Record<string, unknown>;
    const qty = Math.max(1, Number(p.amount ?? p.quantity ?? p.pieces ?? 1) || 1);
    const l = Number(p.length ?? p.L ?? 0) || 0;
    const w = Number(p.width ?? p.W ?? 0) || 0;
    const h = Number(p.height ?? p.H ?? 0) || 0;
    const rawVol = Number(p.weightVol ?? p.volWeight ?? 0) || 0;
    const { volWeight, cbm } = calcDimensions(l, w, h, rawVol, qty);
    return {
      index: idx + 1,
      description: String(p.description ?? p.packageDescription ?? fallback.description ?? `Package #${idx + 1}`),
      quantity: qty,
      weight: round2(Number(p.weight ?? 0) || 0),
      length: round2(l),
      width: round2(w),
      height: round2(h),
      volWeight,
      cbm,
      declaredValue: round2(Number(p.decValue ?? p.declaredValue ?? 0) || 0),
      hsCode: String(p.hsCode ?? p.hscode ?? ""),
    };
  });
}

export function extractTransitDays(
  shipmentDate: Date | string,
  historyRaw: unknown,
  deliveryStatus: string | null
): number | null {
  if (!isDeliveredStatus(deliveryStatus)) return null;
  const start = toDate(shipmentDate);
  if (!start) return null;
  const delivEvent = [...parseTrackingHistory(historyRaw)]
    .reverse()
    .find((e) => isDeliveredStatus(e.status));
  const end = delivEvent ? toDate(delivEvent.timestamp) : null;
  if (!end || end.getTime() < start.getTime()) return null;
  return round2((end.getTime() - start.getTime()) / MS_PER_DAY);
}

export function computeBenchmark(label: string, peers: PeerShipmentInput[]): BenchmarkMetric {
  if (peers.length === 0) {
    return { label, sampleSize: 0, avgCost: 0, avgWeightKg: 0, avgRevPerKg: 0, avgMarginPct: 0, avgTransitDays: null };
  }
  let sumCost = 0;
  let sumWt = 0;
  let revPerKgSum = 0;
  let revPerKgCount = 0;
  let marginSum = 0;
  let marginCount = 0;
  let transitSum = 0;
  let transitCount = 0;

  for (const p of peers) {
    const rev = money(p.totalCost);
    const cos = money(p.cos);
    const wt = p.totalWeight || p.weight || 0;
    sumCost += rev;
    sumWt += wt;
    if (wt > 0 && rev > 0) {
      revPerKgSum += rev / wt;
      revPerKgCount += 1;
    }
    if (rev > 0 && cos > 0) {
      marginSum += ((rev - cos) / rev) * 100;
      marginCount += 1;
    }
    const td = extractTransitDays(p.shipmentDate, p.trackingStatusHistory, p.deliveryStatus || p.trackingStatus);
    if (td != null) {
      transitSum += td;
      transitCount += 1;
    }
  }

  return {
    label,
    sampleSize: peers.length,
    avgCost: round2(sumCost / peers.length),
    avgWeightKg: round2(sumWt / peers.length),
    avgRevPerKg: revPerKgCount > 0 ? round2(revPerKgSum / revPerKgCount) : 0,
    avgMarginPct: marginCount > 0 ? round2(marginSum / marginCount) : 0,
    avgTransitDays: transitCount > 0 ? round2(transitSum / transitCount) : null,
  };
}

function resolveMilestoneIndex(currentStatus: string): number {
  const s = (currentStatus || "Pending").toLowerCase();
  const exact = TRACKING_MILESTONES.findIndex((m) => m.toLowerCase() === s);
  if (exact !== -1) return exact;
  if (s.includes("deliver") && !s.includes("out for")) return 5;
  if (s.includes("out for")) return 4;
  if (s.includes("arriv")) return 3;
  if (s.includes("transit")) return 2;
  if (s.includes("pick")) return 1;
  return 0;
}

export function buildMilestones(
  currentStatus: string,
  history: TrackingEvent[],
  createdAt: Date | string
): MilestoneStep[] {
  const activeIdx = resolveMilestoneIndex(currentStatus);
  const eventByStatus = new Map(history.map((ev) => [ev.status.trim().toLowerCase(), ev]));
  let prevMs: number | null = toDate(createdAt)?.getTime() ?? null;

  return TRACKING_MILESTONES.map((label, idx) => {
    const ev = eventByStatus.get(label.toLowerCase()) ?? null;
    const evMs = ev ? toDate(ev.timestamp)?.getTime() ?? null : null;
    let dwellHoursFromPrev: number | null = null;
    if (evMs != null) {
      if (prevMs != null && evMs >= prevMs) {
        dwellHoursFromPrev = round2((evMs - prevMs) / MS_PER_HOUR);
      }
      prevMs = evMs;
    }
    return {
      status: label,
      state: idx < activeIdx ? "completed" : idx === activeIdx ? "current" : "pending",
      timestamp: ev ? ev.timestamp : idx === 0 ? toIsoString(createdAt) : null,
      location: ev?.location || null,
      dwellHoursFromPrev,
    };
  });
}

export function buildShipment360Analytics(input: {
  shipment: ShipmentInput360;
  currency: string;
  invoices: InvoiceInput360[];
  payments: PaymentInput360[];
  notes: NoteInput360[];
  lanePeers: PeerShipmentInput[];
  customerPeers: PeerShipmentInput[];
  vendorPeers: PeerShipmentInput[];
  now?: Date;
}) {
  const now = input.now ?? new Date();
  const s = input.shipment;
  const currency = input.currency || "PKR";

  const paidByInvoiceId = computePaidByInvoiceId(input.invoices, input.payments);
  const enrichInv = (inv: InvoiceInput360 | null) => {
    if (!inv) return null;
    const settlement = computeInvoiceSettlement(inv, paidByInvoiceId.get(inv.id) ?? 0, now);
    return {
      id: inv.id,
      invoiceNumber: inv.invoiceNumber,
      invoiceDate: toIsoString(inv.invoiceDate),
      profile: inv.profile,
      status: inv.status,
      ...settlement,
      currency: inv.currency || currency,
    };
  };

  const enrichedCustomerInvoice = enrichInv(findInvoiceByProfile(input.invoices, "Customer"));
  const enrichedVendorInvoice = enrichInv(findInvoiceByProfile(input.invoices, "Vendor"));

  // Unit economics & margin
  const revenue = round2(money(s.totalCost) > 0 ? money(s.totalCost) : enrichedCustomerInvoice?.totalAmount ?? 0);
  const vendorCost = round2(money(s.cos) > 0 ? money(s.cos) : enrichedVendorInvoice?.totalAmount ?? 0);
  const { grossProfit, grossMarginPct } = computeGrossMargin(revenue, vendorCost);
  const markupPct = vendorCost > 0 ? round2((grossProfit / vendorCost) * 100) : 0;

  // Weight & dimensions (packages[i].weight holds physical weight; shipment.totalWeight may hold chargeable weight)
  const packages = parsePackages(s.packages, {
    description: s.packageDescription,
    quantity: s.totalPackages || s.amount || 1,
    weight: s.weight || s.totalWeight || 0,
    length: s.length || 0,
    width: s.width || 0,
    height: s.height || 0,
    declaredValue: money(s.declaredValue) || money(s.decValue),
  });
  const totalPieces = sumBy(packages, (p) => p.quantity) || Math.max(1, s.amount || 1);
  const packagesActualWeightSum = round2(sumBy(packages, (p) => p.weight));
  const actualWeightKg = round2(
    packagesActualWeightSum > 0 ? packagesActualWeightSum : s.weight > 0 ? s.weight : s.totalWeight || 0
  );
  const volumetricWeightKg = round2(
    Math.max(s.totalWeightVol || 0, s.weightVol || 0, sumBy(packages, (p) => p.volWeight))
  );
  const chargeableWeightKg = round2(Math.max(actualWeightKg, volumetricWeightKg, s.totalWeight || 0));
  const totalCbm = round2(sumBy(packages, (p) => p.cbm));
  const isVolumetricBilled = volumetricWeightKg > actualWeightKg && volumetricWeightKg > 0;
  const densityLabel = isVolumetricBilled
    ? "Volumetric-Heavy"
    : actualWeightKg > 0 && volumetricWeightKg > 0
      ? "Dense Cargo"
      : "Standard";

  const revPerKg = chargeableWeightKg > 0 ? round2(revenue / chargeableWeightKg) : 0;
  const costPerKg = chargeableWeightKg > 0 && vendorCost > 0 ? round2(vendorCost / chargeableWeightKg) : 0;
  const profitPerKg = chargeableWeightKg > 0 && vendorCost > 0 ? round2(grossProfit / chargeableWeightKg) : 0;
  const revPerPiece = totalPieces > 0 ? round2(revenue / totalPieces) : 0;

  // Charge component breakdown
  const rawCharges = [
    { key: "price", label: "Base Freight", amount: money(s.price) },
    { key: "fixedCharge", label: "Fixed Charge", amount: money(s.fixedCharge) },
    { key: "fuelSurcharge", label: "Fuel Surcharge", amount: money(s.fuelSurcharge) },
    { key: "insurance", label: "Insurance", amount: money(s.insurance) },
    { key: "customs", label: "Customs & Duties", amount: money(s.customs) },
    { key: "tax", label: "Tax / VAT", amount: money(s.tax) },
    { key: "reissue", label: "Reissue Fee", amount: money(s.reissue) },
  ].filter((c) => c.amount > 0);
  const positiveChargeSum = sumBy(rawCharges, (c) => c.amount);
  const charges: ChargeComponent[] = rawCharges.map((c) => ({
    ...c,
    amount: round2(c.amount),
    sharePct: shareOf(c.amount, positiveChargeSum),
  }));
  const discountAmount = round2(money(s.discount));
  const declaredValueAmount = round2(Math.max(money(s.declaredValue), money(s.decValue)));

  // Tracking & SLA
  const history = parseTrackingHistory(s.trackingStatusHistory);
  const currentStatus = s.trackingStatus || s.deliveryStatus || "Pending";
  const isDelivered = isDeliveredStatus(currentStatus);
  const isException = isExceptionStatus(currentStatus);
  const ageDays = ageInDays(s.shipmentDate, now);
  const transitDays = extractTransitDays(s.shipmentDate, s.trackingStatusHistory, currentStatus);
  const elapsedDays = transitDays ?? ageDays;
  const isDelayed =
    !isDelivered && !isException && ((currentStatus.toLowerCase().includes("pending") && ageDays > 3) || ageDays > 7);
  const milestones = buildMilestones(currentStatus, history, s.createdAt);

  // Benchmarks (exclude self)
  const laneExSelf = input.lanePeers.filter((p) => p.id !== s.id);
  const laneBenchmark = computeBenchmark(`${resolveCountryName(s.destination)} Lane`, laneExSelf);
  const customerBenchmark = computeBenchmark("Customer Avg", input.customerPeers.filter((p) => p.id !== s.id));
  const vendorBenchmark = computeBenchmark(s.vendor || "Carrier Avg", input.vendorPeers.filter((p) => p.id !== s.id));

  const deltas = {
    vsLaneRevPerKgPct: pctDelta(revPerKg, laneBenchmark.avgRevPerKg),
    vsLaneMarginPct: vendorCost > 0 && laneBenchmark.avgMarginPct > 0 ? round2(grossMarginPct - laneBenchmark.avgMarginPct) : null,
    vsCustomerCostPct: pctDelta(revenue, customerBenchmark.avgCost),
    vsVendorMarginPct: vendorCost > 0 && vendorBenchmark.avgMarginPct > 0 ? round2(grossMarginPct - vendorBenchmark.avgMarginPct) : null,
  };

  // Lane monthly trend (last 12 months)
  const trendMap = new Map<
    string,
    { key: string; label: string; revenue: number; profit: number; shipments: number; avgRevPerKgSum: number; wtCount: number }
  >();
  for (const p of input.lanePeers) {
    const d = toDate(p.shipmentDate);
    if (!d) continue;
    const key = monthKey(d);
    const rev = money(p.totalCost);
    const cos = money(p.cos);
    const wt = p.totalWeight || p.weight || 0;
    const entry = trendMap.get(key) ?? {
      key,
      label: monthLabel(key),
      revenue: 0,
      profit: 0,
      shipments: 0,
      avgRevPerKgSum: 0,
      wtCount: 0,
    };
    entry.revenue += rev;
    entry.profit += cos > 0 ? rev - cos : 0;
    entry.shipments += 1;
    if (wt > 0 && rev > 0) {
      entry.avgRevPerKgSum += rev / wt;
      entry.wtCount += 1;
    }
    trendMap.set(key, entry);
  }
  const laneTrend = Array.from(trendMap.values())
    .sort((a, b) => a.key.localeCompare(b.key))
    .slice(-12)
    .map((pt) => ({
      key: pt.key,
      label: pt.label,
      revenue: round2(pt.revenue),
      profit: round2(pt.profit),
      shipments: pt.shipments,
      avgRevPerKg: pt.wtCount > 0 ? round2(pt.avgRevPerKgSum / pt.wtCount) : 0,
    }));

  // Shipment Health Score (0..100)
  const effectiveInvoiceStatus = enrichedCustomerInvoice?.status || s.invoiceStatus || "Unpaid";
  const [paymentScore, paymentDetail]: [number, string] =
    effectiveInvoiceStatus === "Paid"
      ? [100, "Customer invoice paid in full"]
      : effectiveInvoiceStatus === "Partial"
        ? [65, `${enrichedCustomerInvoice?.paymentPct ?? 0}% collected`]
        : effectiveInvoiceStatus === "Cancelled"
          ? [30, "Invoice cancelled"]
          : enrichedCustomerInvoice?.isOverdue
            ? [15, `Overdue (${enrichedCustomerInvoice.ageDays}d old)`]
            : [40, `Unpaid (${enrichedCustomerInvoice?.ageDays ?? ageDays}d old)`];

  const [marginScore, marginDetail]: [number, string] =
    !(vendorCost > 0 && revenue > 0)
      ? [50, "Vendor cost not recorded"]
      : grossMarginPct >= 25
        ? [100, `Strong ${grossMarginPct}% gross margin`]
        : grossMarginPct >= 15
          ? [80, `Healthy ${grossMarginPct}% gross margin`]
          : grossMarginPct >= 8
            ? [55, `Thin ${grossMarginPct}% gross margin`]
            : grossMarginPct >= 0
              ? [30, `Very low ${grossMarginPct}% margin`]
              : [5, `Loss-making (${grossMarginPct}%)`];

  const [slaScore, slaDetail]: [number, string] = isDelivered
    ? [100, transitDays != null ? `Delivered in ${transitDays}d` : "Delivered successfully"]
    : isException
      ? [15, `Exception: ${currentStatus}`]
      : isDelayed
        ? [35, `In ${currentStatus} for ${ageDays}d`]
        : [80, `On track (${ageDays}d since dispatch)`];

  const completenessChecks = [
    Boolean(s.trackingId),
    Boolean(s.invoiceNumber),
    Boolean(s.vendor),
    actualWeightKg > 0,
    Boolean(s.recipientName && s.destination),
    vendorCost > 0,
  ];
  const missingCount = completenessChecks.filter((x) => !x).length;
  const completenessScore = Math.round(((completenessChecks.length - missingCount) / completenessChecks.length) * 100);
  const completenessDetail =
    missingCount === 0
      ? "All operational & billing fields complete"
      : `${missingCount} field${missingCount === 1 ? "" : "s"} missing`;

  const billingVariance =
    enrichedCustomerInvoice && revenue > 0 ? Math.abs(revenue - enrichedCustomerInvoice.totalAmount) : 0;
  const [billingScore, billingDetail]: [number, string] = !enrichedCustomerInvoice
    ? [40, "No customer invoice linked"]
    : billingVariance <= 1
      ? [100, "Shipment matches invoice total"]
      : [
          billingVariance / revenue <= 0.05 ? 75 : 35,
          `Variance of ${fmtCurrencyInt(currency, billingVariance)}`,
        ];

  const healthFactors = [
    makeHealthFactor("payment", "Payment Status", paymentScore, 25, paymentDetail),
    makeHealthFactor("margin", "Margin Quality", marginScore, 25, marginDetail),
    makeHealthFactor("sla", "Transit & SLA", slaScore, 25, slaDetail),
    makeHealthFactor("completeness", "Data Completeness", completenessScore, 15, completenessDetail),
    makeHealthFactor("billing", "Billing Accuracy", billingScore, 10, billingDetail),
  ];
  const healthScore = computeWeightedScore(healthFactors);
  const healthTier = scoreToHealthTier(healthScore);

  // Actionable BI Insights
  const insights = createInsightCollector(6);
  if (isException) {
    insights.add(
      "exception",
      "critical",
      `Shipment exception: ${currentStatus}`,
      "Immediate carrier escalation recommended to resolve delivery hold or loss."
    );
  }
  if (vendorCost > 0 && grossProfit < 0) {
    insights.add(
      "negative-margin",
      "critical",
      "Negative margin shipment",
      `Vendor cost exceeds customer billing by ${fmtCurrencyInt(currency, Math.abs(grossProfit))}. Audit rate calculation or manual override.`,
      `${grossMarginPct}%`
    );
  } else if (vendorCost > 0 && grossMarginPct < 10) {
    insights.add(
      "thin-margin",
      "warning",
      "Thin gross margin",
      `Margin is ${grossMarginPct}% vs ${laneBenchmark.avgMarginPct}% lane average. Review buy rate and surcharges.`,
      `${grossMarginPct}%`
    );
  } else if (vendorCost === 0 && revenue > 0) {
    insights.add(
      "missing-cost",
      "warning",
      "Carrier cost not recorded",
      "Link a vendor bill or enter Cost of Sales (COS) to unlock true gross profit tracking."
    );
  }
  if (enrichedCustomerInvoice?.isOverdue) {
    insights.add(
      "overdue-invoice",
      "warning",
      "Customer invoice overdue",
      `${fmtCurrencyInt(currency, enrichedCustomerInvoice.dueAmount)} remains unpaid after ${enrichedCustomerInvoice.ageDays} days.`,
      `${enrichedCustomerInvoice.ageDays}d`
    );
  }
  if (isVolumetricBilled) {
    insights.add(
      "volumetric-weight",
      "info",
      "Volumetric weight billing applies",
      `Dimensional weight (${volumetricWeightKg} kg) exceeds actual weight (${actualWeightKg} kg). Optimize packaging to reduce carrier cost.`,
      `${round2(volumetricWeightKg - actualWeightKg)} kg gap`
    );
  }
  if (declaredValueAmount >= 500 && money(s.insurance) <= 0) {
    insights.add(
      "uninsured-high-value",
      "warning",
      "High-value cargo without insurance",
      `Declared value is USD ${Math.round(declaredValueAmount).toLocaleString()} with no insurance charge recorded.`
    );
  }
  if (deltas.vsLaneRevPerKgPct != null && Math.abs(deltas.vsLaneRevPerKgPct) >= 20 && laneBenchmark.sampleSize >= 3) {
    const above = deltas.vsLaneRevPerKgPct > 0;
    insights.add(
      "lane-rate-variance",
      above ? "positive" : "warning",
      above ? "Above-lane yield per kg" : "Below-lane yield per kg",
      `Yield is ${currency} ${revPerKg}/kg vs ${currency} ${laneBenchmark.avgRevPerKg}/kg on the ${laneBenchmark.label}.`,
      `${above ? "+" : ""}${deltas.vsLaneRevPerKgPct}%`
    );
  }

  return {
    shipment: {
      id: s.id,
      trackingId: s.trackingId || s.referenceNumber,
      invoiceNumber: s.invoiceNumber,
      referenceNumber: s.referenceNumber,
      agency: s.agency,
      office: s.office,
      senderName: s.senderName,
      senderAddress: s.senderAddress,
      recipientName: s.recipientName,
      recipientAddress: s.recipientAddress,
      destination: s.destination,
      destinationName: resolveCountryName(s.destination),
      deliveryTime: s.deliveryTime,
      invoiceStatus: effectiveInvoiceStatus,
      deliveryStatus: s.deliveryStatus || currentStatus,
      trackingStatus: currentStatus,
      shippingMode: s.shippingMode || "—",
      packaging: s.packaging || "—",
      vendor: s.vendor || "Unassigned",
      serviceMode: s.serviceMode || s.shippingMode || "Standard",
      packageDescription: s.packageDescription || "",
      manualRate: Boolean(s.manualRate),
      shipmentDate: toIsoString(s.shipmentDate),
      createdAt: toIsoString(s.createdAt),
      declaredValue: declaredValueAmount,
      discount: discountAmount,
      profitPercentage: round2(s.profitPercentage || 0),
    },
    health: {
      score: healthScore,
      tier: healthTier,
      isDelayed,
      isException,
      isDelivered,
      ageDays,
      elapsedDays,
      factors: healthFactors,
    },
    kpis: {
      revenue,
      vendorCost,
      grossProfit,
      grossMarginPct,
      markupPct,
      actualWeightKg,
      volumetricWeightKg,
      chargeableWeightKg,
      totalCbm,
      totalPieces,
      isVolumetricBilled,
      densityLabel,
      revPerKg,
      costPerKg,
      profitPerKg,
      revPerPiece,
      customerPaidAmount: enrichedCustomerInvoice?.paidAmount ?? (effectiveInvoiceStatus === "Paid" ? revenue : 0),
      customerDueAmount: enrichedCustomerInvoice?.dueAmount ?? (effectiveInvoiceStatus === "Paid" ? 0 : revenue),
      customerPaymentPct: enrichedCustomerInvoice?.paymentPct ?? (effectiveInvoiceStatus === "Paid" ? 100 : 0),
      vendorPaidAmount: enrichedVendorInvoice?.paidAmount ?? 0,
      vendorDueAmount: enrichedVendorInvoice?.dueAmount ?? vendorCost,
      declaredValue: declaredValueAmount,
      discount: discountAmount,
      transitDays,
    },
    deltas,
    charges,
    benchmarks: { lane: laneBenchmark, customer: customerBenchmark, vendor: vendorBenchmark },
    laneTrend,
    milestones,
    trackingHistory: history,
    packages,
    invoices: { customer: enrichedCustomerInvoice, vendor: enrichedVendorInvoice },
    payments: input.payments.map((p) => ({
      id: p.id,
      transactionType: p.transactionType,
      date: toIsoString(p.date),
      amount: round2(money(p.amount)),
      mode: (p.mode || "UNSPECIFIED").replace(/_/g, " "),
      reference: p.reference,
      invoice: p.invoice,
      description: p.description,
    })),
    notes: input.notes.map((n) => ({
      id: n.id,
      number: n.number,
      kind: n.kind,
      type: n.type,
      amount: round2(money(n.amount)),
      date: toIsoString(n.date),
      description: n.description,
      currency: n.currency || currency,
    })),
    insights: insights.list(),
    relatedShipments: laneExSelf.slice(0, 50).map((p) => ({
      id: p.id,
      trackingId: p.trackingId || p.invoiceNumber || String(p.id),
      invoiceNumber: p.invoiceNumber,
      senderName: p.senderName,
      recipientName: p.recipientName,
      destination: p.destination,
      destinationName: resolveCountryName(p.destination),
      vendor: p.vendor || "—",
      serviceMode: p.serviceMode || "—",
      weight: round2(p.totalWeight || p.weight || 0),
      totalCost: round2(money(p.totalCost)),
      deliveryStatus: p.deliveryStatus || p.trackingStatus || "Pending",
      invoiceStatus: p.invoiceStatus || "Unpaid",
      shipmentDate: toIsoString(p.shipmentDate),
    })),
  };
}
