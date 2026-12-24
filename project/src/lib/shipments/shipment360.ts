import { Country } from "country-state-city";
import { money } from "@/lib/money";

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

export interface HealthFactor {
  key: string;
  label: string;
  score: number;
  weight: number;
  detail: string;
  status: "strong" | "moderate" | "risk";
}

export interface ShipmentInsight {
  id: string;
  severity: "positive" | "info" | "warning" | "critical";
  title: string;
  description: string;
  metric?: string;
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

const MS_PER_HOUR = 3_600_000;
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
  if (rawPackages) {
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
  }

  if (list.length === 0) {
    const qty = Math.max(1, Number(fallback.quantity) || 1);
    const l = Number(fallback.length) || 0;
    const w = Number(fallback.width) || 0;
    const h = Number(fallback.height) || 0;
    const volWeight = l > 0 && w > 0 && h > 0 ? round2((l * w * h) / 5000) : 0;
    const cbm = l > 0 && w > 0 && h > 0 ? round2((l * w * h) / 1_000_000) : 0;
    return [
      {
        index: 1,
        description: fallback.description || "General Cargo",
        quantity: qty,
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
    const volWeight =
      rawVol > 0 ? round2(rawVol) : l > 0 && w > 0 && h > 0 ? round2((l * w * h) / 5000) : 0;
    const cbm = l > 0 && w > 0 && h > 0 ? round2(((l * w * h) / 1_000_000) * qty) : 0;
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
  const status = (deliveryStatus || "").toLowerCase();
  if (!status.includes("deliver") || status.includes("out for")) return null;
  const startMs = new Date(shipmentDate).getTime();
  if (isNaN(startMs)) return null;
  const events = parseTrackingHistory(historyRaw);
  const delivEvent = [...events]
    .reverse()
    .find((e) => e.status.toLowerCase().includes("deliver") && !e.status.toLowerCase().includes("out for"));
  if (!delivEvent) return null;
  const endMs = new Date(delivEvent.timestamp).getTime();
  if (isNaN(endMs) || endMs < startMs) return null;
  return round2((endMs - startMs) / MS_PER_DAY);
}

export function computeBenchmark(
  label: string,
  peers: PeerShipmentInput[]
): BenchmarkMetric {
  if (peers.length === 0) {
    return {
      label,
      sampleSize: 0,
      avgCost: 0,
      avgWeightKg: 0,
      avgRevPerKg: 0,
      avgMarginPct: 0,
      avgTransitDays: null,
    };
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

export function pctDelta(current: number, benchmark: number): number | null {
  if (!Number.isFinite(benchmark) || Math.abs(benchmark) < 0.0001) return null;
  return round2(((current - benchmark) / Math.abs(benchmark)) * 100);
}

export function buildMilestones(
  currentStatus: string,
  history: TrackingEvent[],
  createdAt: Date | string
): MilestoneStep[] {
  const lowerCurrent = (currentStatus || "Pending").toLowerCase();
  let activeIdx = TRACKING_MILESTONES.findIndex(
    (m) => m.toLowerCase() === lowerCurrent
  );
  if (activeIdx === -1) {
    if (lowerCurrent.includes("deliver") && !lowerCurrent.includes("out for")) activeIdx = 5;
    else if (lowerCurrent.includes("out for")) activeIdx = 4;
    else if (lowerCurrent.includes("arriv")) activeIdx = 3;
    else if (lowerCurrent.includes("transit")) activeIdx = 2;
    else if (lowerCurrent.includes("pick")) activeIdx = 1;
    else if (lowerCurrent.includes("book") || lowerCurrent.includes("process")) activeIdx = 0;
    else activeIdx = 0;
  }

  const eventByStatus = new Map<string, TrackingEvent>();
  for (const ev of history) {
    const k = ev.status.trim().toLowerCase();
    eventByStatus.set(k, ev);
  }

  let prevMs: number | null = new Date(createdAt).getTime();
  if (isNaN(prevMs)) prevMs = null;

  return TRACKING_MILESTONES.map((label, idx) => {
    const ev = eventByStatus.get(label.toLowerCase()) ?? null;
    const evMs = ev ? new Date(ev.timestamp).getTime() : null;
    let dwellHoursFromPrev: number | null = null;
    if (evMs != null && !isNaN(evMs)) {
      if (prevMs != null && evMs >= prevMs) {
        dwellHoursFromPrev = round2((evMs - prevMs) / MS_PER_HOUR);
      }
      prevMs = evMs;
    }

    const state: MilestoneStep["state"] =
      idx < activeIdx ? "completed" : idx === activeIdx ? "current" : "pending";

    return {
      status: label,
      state,
      timestamp: ev ? ev.timestamp : idx === 0 ? new Date(createdAt).toISOString() : null,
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

  const customerInvoice =
    input.invoices.find((inv) => inv.profile === "Customer" || (!inv.profile && inv.customerId && !inv.vendorId)) ?? null;
  const vendorInvoice =
    input.invoices.find((inv) => inv.profile === "Vendor" || (!inv.profile && inv.vendorId && !inv.customerId)) ?? null;

  // Map invoice paid totals via allocations + direct unallocated payments
  const paidByInvoiceId = new Map<number, number>();
  const idByNumber = new Map<string, number>();
  for (const inv of input.invoices) {
    idByNumber.set(inv.invoiceNumber, inv.id);
    const allocSum = (inv.allocations ?? []).reduce((acc, a) => acc + money(a.amount), 0);
    paidByInvoiceId.set(inv.id, round2(allocSum));
  }
  for (const pay of input.payments) {
    if (!pay.invoice) continue;
    const invId = idByNumber.get(pay.invoice);
    if (invId == null) continue;
    const allocs = pay.allocations ?? [];
    if (allocs.some((a) => a.invoiceId === invId)) continue;
    const elsewhere = allocs.reduce((acc, a) => acc + money(a.amount), 0);
    const unalloc = Math.max(0, round2(money(pay.amount) - elsewhere));
    if (unalloc > 0) {
      paidByInvoiceId.set(invId, round2((paidByInvoiceId.get(invId) ?? 0) + unalloc));
    }
  }

  const enrichInv = (inv: InvoiceInput360 | null) => {
    if (!inv) return null;
    const totalAmount = round2(money(inv.totalAmount));
    const paidAmount = round2(Math.min(totalAmount, paidByInvoiceId.get(inv.id) ?? 0));
    const dueAmount =
      inv.status === "Cancelled"
        ? 0
        : inv.status === "Paid" && paidAmount === 0
        ? 0
        : round2(Math.max(0, totalAmount - paidAmount));
    const invDate = new Date(inv.invoiceDate);
    const ageDays = isNaN(invDate.getTime())
      ? 0
      : Math.max(0, Math.floor((now.getTime() - invDate.getTime()) / MS_PER_DAY));
    const paymentPct =
      totalAmount > 0
        ? inv.status === "Paid" && dueAmount === 0
          ? 100
          : Math.min(100, Math.round((paidAmount / totalAmount) * 100))
        : 0;
    return {
      id: inv.id,
      invoiceNumber: inv.invoiceNumber,
      invoiceDate: new Date(inv.invoiceDate).toISOString(),
      profile: inv.profile,
      status: inv.status,
      totalAmount,
      paidAmount,
      dueAmount,
      paymentPct,
      currency: inv.currency || currency,
      ageDays,
      isOverdue: inv.status !== "Cancelled" && dueAmount > 0.01 && ageDays > 30,
    };
  };

  const enrichedCustomerInvoice = enrichInv(customerInvoice);
  const enrichedVendorInvoice = enrichInv(vendorInvoice);

  // Unit economics & margin
  const revenue = round2(
    money(s.totalCost) > 0
      ? money(s.totalCost)
      : enrichedCustomerInvoice?.totalAmount ?? 0
  );
  const vendorCost = round2(
    money(s.cos) > 0
      ? money(s.cos)
      : enrichedVendorInvoice?.totalAmount ?? 0
  );
  const grossProfit = round2(vendorCost > 0 ? revenue - vendorCost : 0);
  const grossMarginPct =
    revenue > 0 && vendorCost > 0 ? round2((grossProfit / revenue) * 100) : 0;
  const markupPct =
    vendorCost > 0 ? round2((grossProfit / vendorCost) * 100) : 0;

  // Weight & dimensions
  const packages = parsePackages(s.packages, {
    description: s.packageDescription,
    quantity: s.totalPackages || s.amount || 1,
    weight: s.weight || s.totalWeight || 0,
    length: s.length || 0,
    width: s.width || 0,
    height: s.height || 0,
    declaredValue: money(s.declaredValue) || money(s.decValue),
  });
  const totalPieces = packages.reduce((acc, p) => acc + p.quantity, 0) || Math.max(1, s.amount || 1);
  // Note: add-shipment stores chargeable weight in shipment.totalWeight;
  // true physical (actual) weight lives in packages[i].weight (or shipment.weight).
  const packagesActualWeightSum = round2(
    packages.reduce((acc, p) => acc + p.weight, 0)
  );
  const actualWeightKg = round2(
    packagesActualWeightSum > 0
      ? packagesActualWeightSum
      : s.weight > 0
      ? s.weight
      : s.totalWeight || 0
  );
  const volumetricWeightKg = round2(
    Math.max(
      s.totalWeightVol || 0,
      s.weightVol || 0,
      packages.reduce((acc, p) => acc + p.volWeight, 0)
    )
  );
  const chargeableWeightKg = round2(
    Math.max(actualWeightKg, volumetricWeightKg, s.totalWeight || 0)
  );
  const totalCbm = round2(packages.reduce((acc, p) => acc + p.cbm, 0));
  const isVolumetricBilled = volumetricWeightKg > actualWeightKg && volumetricWeightKg > 0;
  const densityLabel = isVolumetricBilled
    ? "Volumetric-Heavy"
    : actualWeightKg > 0 && volumetricWeightKg > 0
    ? "Dense Cargo"
    : "Standard";

  const revPerKg = chargeableWeightKg > 0 ? round2(revenue / chargeableWeightKg) : 0;
  const costPerKg =
    chargeableWeightKg > 0 && vendorCost > 0 ? round2(vendorCost / chargeableWeightKg) : 0;
  const profitPerKg =
    chargeableWeightKg > 0 && vendorCost > 0 ? round2(grossProfit / chargeableWeightKg) : 0;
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
  const positiveChargeSum = rawCharges.reduce((acc, c) => acc + c.amount, 0);
  const charges: ChargeComponent[] = rawCharges.map((c) => ({
    ...c,
    amount: round2(c.amount),
    sharePct: positiveChargeSum > 0 ? round2((c.amount / positiveChargeSum) * 100) : 0,
  }));
  const discountAmount = round2(money(s.discount));
  const declaredValueAmount = round2(Math.max(money(s.declaredValue), money(s.decValue)));

  // Tracking & SLA
  const history = parseTrackingHistory(s.trackingStatusHistory);
  const currentStatus = s.trackingStatus || s.deliveryStatus || "Pending";
  const lowerStatus = currentStatus.toLowerCase();
  const isDelivered = lowerStatus.includes("deliver") && !lowerStatus.includes("out for");
  const isException =
    lowerStatus.includes("lost") ||
    lowerStatus.includes("cancel") ||
    lowerStatus.includes("hold") ||
    lowerStatus.includes("return") ||
    lowerStatus.includes("fail");

  const shipMs = new Date(s.shipmentDate).getTime();
  const ageDays = isNaN(shipMs)
    ? 0
    : Math.max(0, Math.floor((now.getTime() - shipMs) / MS_PER_DAY));
  const transitDays = extractTransitDays(s.shipmentDate, s.trackingStatusHistory, currentStatus);
  const elapsedDays = transitDays != null ? transitDays : ageDays;
  const isDelayed =
    !isDelivered &&
    !isException &&
    ((lowerStatus.includes("pending") && ageDays > 3) || ageDays > 7);

  const milestones = buildMilestones(currentStatus, history, s.createdAt);

  // Benchmarks (exclude self from peer comparisons)
  const laneExSelf = input.lanePeers.filter((p) => p.id !== s.id);
  const custExSelf = input.customerPeers.filter((p) => p.id !== s.id);
  const vendExSelf = input.vendorPeers.filter((p) => p.id !== s.id);

  const laneBenchmark = computeBenchmark(`${resolveCountryName(s.destination)} Lane`, laneExSelf);
  const customerBenchmark = computeBenchmark("Customer Avg", custExSelf);
  const vendorBenchmark = computeBenchmark(s.vendor || "Carrier Avg", vendExSelf);

  const deltas = {
    vsLaneRevPerKgPct: pctDelta(revPerKg, laneBenchmark.avgRevPerKg),
    vsLaneMarginPct:
      vendorCost > 0 && laneBenchmark.avgMarginPct > 0
        ? round2(grossMarginPct - laneBenchmark.avgMarginPct)
        : null,
    vsCustomerCostPct: pctDelta(revenue, customerBenchmark.avgCost),
    vsVendorMarginPct:
      vendorCost > 0 && vendorBenchmark.avgMarginPct > 0
        ? round2(grossMarginPct - vendorBenchmark.avgMarginPct)
        : null,
  };

  // Lane monthly trend (include current shipment + lane peers)
  const trendMap = new Map<string, { key: string; label: string; revenue: number; profit: number; shipments: number; avgRevPerKgSum: number; wtCount: number }>();
  for (const p of input.lanePeers) {
    const d = new Date(p.shipmentDate);
    if (isNaN(d.getTime())) continue;
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    const label = d.toLocaleDateString("en-US", { month: "short", year: "2-digit" });
    const rev = money(p.totalCost);
    const cos = money(p.cos);
    const wt = p.totalWeight || p.weight || 0;
    const existing = trendMap.get(key);
    if (existing) {
      existing.revenue += rev;
      existing.profit += cos > 0 ? rev - cos : 0;
      existing.shipments += 1;
      if (wt > 0 && rev > 0) {
        existing.avgRevPerKgSum += rev / wt;
        existing.wtCount += 1;
      }
    } else {
      trendMap.set(key, {
        key,
        label,
        revenue: rev,
        profit: cos > 0 ? rev - cos : 0,
        shipments: 1,
        avgRevPerKgSum: wt > 0 && rev > 0 ? rev / wt : 0,
        wtCount: wt > 0 && rev > 0 ? 1 : 0,
      });
    }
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
  const effectiveInvoiceStatus =
    enrichedCustomerInvoice?.status || s.invoiceStatus || "Unpaid";
  let paymentScore = 50;
  let paymentDetail = `Status: ${effectiveInvoiceStatus}`;
  if (effectiveInvoiceStatus === "Paid") {
    paymentScore = 100;
    paymentDetail = "Customer invoice paid in full";
  } else if (effectiveInvoiceStatus === "Partial") {
    paymentScore = 65;
    paymentDetail = `${enrichedCustomerInvoice?.paymentPct ?? 0}% collected`;
  } else if (effectiveInvoiceStatus === "Cancelled") {
    paymentScore = 30;
    paymentDetail = "Invoice cancelled";
  } else if (enrichedCustomerInvoice?.isOverdue) {
    paymentScore = 15;
    paymentDetail = `Overdue (${enrichedCustomerInvoice.ageDays}d old)`;
  } else {
    paymentScore = 40;
    paymentDetail = `Unpaid (${enrichedCustomerInvoice?.ageDays ?? ageDays}d old)`;
  }

  let marginScore = 50;
  let marginDetail = "Vendor cost not recorded";
  if (vendorCost > 0 && revenue > 0) {
    if (grossMarginPct >= 25) {
      marginScore = 100;
      marginDetail = `Strong ${grossMarginPct}% gross margin`;
    } else if (grossMarginPct >= 15) {
      marginScore = 80;
      marginDetail = `Healthy ${grossMarginPct}% gross margin`;
    } else if (grossMarginPct >= 8) {
      marginScore = 55;
      marginDetail = `Thin ${grossMarginPct}% gross margin`;
    } else if (grossMarginPct >= 0) {
      marginScore = 30;
      marginDetail = `Very low ${grossMarginPct}% margin`;
    } else {
      marginScore = 5;
      marginDetail = `Loss-making (${grossMarginPct}%)`;
    }
  }

  let slaScore = 80;
  let slaDetail = `Current status: ${currentStatus}`;
  if (isDelivered) {
    slaScore = 100;
    slaDetail = transitDays != null ? `Delivered in ${transitDays}d` : "Delivered successfully";
  } else if (isException) {
    slaScore = 15;
    slaDetail = `Exception: ${currentStatus}`;
  } else if (isDelayed) {
    slaScore = 35;
    slaDetail = `In ${currentStatus} for ${ageDays}d`;
  } else {
    slaScore = 80;
    slaDetail = `On track (${ageDays}d since dispatch)`;
  }

  const completenessChecks = [
    Boolean(s.trackingId),
    Boolean(s.invoiceNumber),
    Boolean(s.vendor),
    actualWeightKg > 0,
    Boolean(s.recipientName && s.destination),
    vendorCost > 0,
  ];
  const completenessScore = Math.round(
    (completenessChecks.filter(Boolean).length / completenessChecks.length) * 100
  );
  const missingCount = completenessChecks.filter((x) => !x).length;
  const completenessDetail =
    missingCount === 0
      ? "All operational & billing fields complete"
      : `${missingCount} field${missingCount === 1 ? "" : "s"} missing`;

  const billingVariance =
    enrichedCustomerInvoice && revenue > 0
      ? Math.abs(revenue - enrichedCustomerInvoice.totalAmount)
      : 0;
  const billingScore =
    !enrichedCustomerInvoice
      ? 40
      : billingVariance <= 1
      ? 100
      : billingVariance / revenue <= 0.05
      ? 75
      : 35;
  const billingDetail = !enrichedCustomerInvoice
    ? "No customer invoice linked"
    : billingVariance <= 1
    ? "Shipment matches invoice total"
    : `Variance of ${currency} ${Math.round(billingVariance).toLocaleString()}`;

  const toStatus = (v: number): HealthFactor["status"] =>
    v >= 75 ? "strong" : v >= 45 ? "moderate" : "risk";

  const healthFactors: HealthFactor[] = [
    { key: "payment", label: "Payment Status", score: paymentScore, weight: 25, detail: paymentDetail, status: toStatus(paymentScore) },
    { key: "margin", label: "Margin Quality", score: marginScore, weight: 25, detail: marginDetail, status: toStatus(marginScore) },
    { key: "sla", label: "Transit & SLA", score: slaScore, weight: 25, detail: slaDetail, status: toStatus(slaScore) },
    { key: "completeness", label: "Data Completeness", score: completenessScore, weight: 15, detail: completenessDetail, status: toStatus(completenessScore) },
    { key: "billing", label: "Billing Accuracy", score: billingScore, weight: 10, detail: billingDetail, status: toStatus(billingScore) },
  ];

  const healthScore = Math.round(
    healthFactors.reduce((acc, f) => acc + f.score * (f.weight / 100), 0)
  );
  const healthTier: "Excellent" | "Healthy" | "Watch" | "At Risk" =
    healthScore >= 82
      ? "Excellent"
      : healthScore >= 65
      ? "Healthy"
      : healthScore >= 45
      ? "Watch"
      : "At Risk";

  // Actionable BI Insights (clean, high-signal only)
  const insights: ShipmentInsight[] = [];
  if (isException) {
    insights.push({
      id: "exception",
      severity: "critical",
      title: `Shipment exception: ${currentStatus}`,
      description: "Immediate carrier escalation recommended to resolve delivery hold or loss.",
    });
  }
  if (vendorCost > 0 && grossProfit < 0) {
    insights.push({
      id: "negative-margin",
      severity: "critical",
      title: "Negative margin shipment",
      description: `Vendor cost exceeds customer billing by ${currency} ${Math.round(Math.abs(grossProfit)).toLocaleString()}. Audit rate calculation or manual override.`,
      metric: `${grossMarginPct}%`,
    });
  } else if (vendorCost > 0 && grossMarginPct < 10) {
    insights.push({
      id: "thin-margin",
      severity: "warning",
      title: "Thin gross margin",
      description: `Margin is ${grossMarginPct}% vs ${laneBenchmark.avgMarginPct}% lane average. Review buy rate and surcharges.`,
      metric: `${grossMarginPct}%`,
    });
  } else if (vendorCost === 0 && revenue > 0) {
    insights.push({
      id: "missing-cost",
      severity: "warning",
      title: "Carrier cost not recorded",
      description: "Link a vendor bill or enter Cost of Sales (COS) to unlock true gross profit tracking.",
    });
  }
  if (enrichedCustomerInvoice?.isOverdue) {
    insights.push({
      id: "overdue-invoice",
      severity: "warning",
      title: "Customer invoice overdue",
      description: `${currency} ${Math.round(enrichedCustomerInvoice.dueAmount).toLocaleString()} remains unpaid after ${enrichedCustomerInvoice.ageDays} days.`,
      metric: `${enrichedCustomerInvoice.ageDays}d`,
    });
  }
  if (isVolumetricBilled) {
    insights.push({
      id: "volumetric-weight",
      severity: "info",
      title: "Volumetric weight billing applies",
      description: `Dimensional weight (${volumetricWeightKg} kg) exceeds actual weight (${actualWeightKg} kg). Optimize packaging to reduce carrier cost.`,
      metric: `${round2(volumetricWeightKg - actualWeightKg)} kg gap`,
    });
  }
  if (declaredValueAmount >= 500 && money(s.insurance) <= 0) {
    insights.push({
      id: "uninsured-high-value",
      severity: "warning",
      title: "High-value cargo without insurance",
      description: `Declared value is USD ${Math.round(declaredValueAmount).toLocaleString()} with no insurance charge recorded.`,
    });
  }
  if (
    deltas.vsLaneRevPerKgPct != null &&
    Math.abs(deltas.vsLaneRevPerKgPct) >= 20 &&
    laneBenchmark.sampleSize >= 3
  ) {
    insights.push({
      id: "lane-rate-variance",
      severity: deltas.vsLaneRevPerKgPct > 0 ? "positive" : "warning",
      title:
        deltas.vsLaneRevPerKgPct > 0
          ? "Above-lane yield per kg"
          : "Below-lane yield per kg",
      description: `Yield is ${currency} ${revPerKg}/kg vs ${currency} ${laneBenchmark.avgRevPerKg}/kg on the ${laneBenchmark.label}.`,
      metric: `${deltas.vsLaneRevPerKgPct > 0 ? "+" : ""}${deltas.vsLaneRevPerKgPct}%`,
    });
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
      shipmentDate: new Date(s.shipmentDate).toISOString(),
      createdAt: new Date(s.createdAt).toISOString(),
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
    benchmarks: {
      lane: laneBenchmark,
      customer: customerBenchmark,
      vendor: vendorBenchmark,
    },
    laneTrend,
    milestones,
    trackingHistory: history,
    packages,
    invoices: {
      customer: enrichedCustomerInvoice,
      vendor: enrichedVendorInvoice,
    },
    payments: input.payments.map((p) => ({
      id: p.id,
      transactionType: p.transactionType,
      date: new Date(p.date).toISOString(),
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
      date: new Date(n.date).toISOString(),
      description: n.description,
      currency: n.currency || currency,
    })),
    insights: insights.slice(0, 6),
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
      shipmentDate: new Date(p.shipmentDate).toISOString(),
    })),
  };
}
