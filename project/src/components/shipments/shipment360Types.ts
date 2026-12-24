import type {
  BenchmarkMetric,
  ChargeComponent,
  HealthFactor,
  MilestoneStep,
  ParsedPackage,
  ShipmentInsight,
  TrackingEvent,
} from "@/lib/shipments/shipment360";

export interface Shipment360Invoice {
  id: number;
  invoiceNumber: string;
  invoiceDate: string;
  profile: string;
  status: string;
  totalAmount: number;
  paidAmount: number;
  dueAmount: number;
  paymentPct: number;
  currency: string;
  ageDays: number;
  isOverdue: boolean;
}

export interface Shipment360Payment {
  id: number;
  transactionType: string;
  date: string;
  amount: number;
  mode: string;
  reference: string | null;
  invoice: string | null;
  description: string | null;
}

export interface Shipment360Note {
  id: number;
  number: string;
  kind: "CREDIT_NOTE" | "DEBIT_NOTE";
  type: string;
  amount: number;
  date: string;
  description: string | null;
  currency: string;
}

export interface Shipment360Related {
  id: number;
  trackingId: string;
  invoiceNumber: string | null;
  senderName: string;
  recipientName: string;
  destination: string;
  destinationName: string;
  vendor: string;
  serviceMode: string;
  weight: number;
  totalCost: number;
  deliveryStatus: string;
  invoiceStatus: string;
  shipmentDate: string;
}

export interface Shipment360Data {
  shipment: {
    id: number;
    trackingId: string;
    invoiceNumber: string | null;
    referenceNumber: string;
    agency: string | null;
    office: string | null;
    senderName: string;
    senderAddress: string;
    recipientName: string;
    recipientAddress: string;
    destination: string;
    destinationName: string;
    deliveryTime: string | null;
    invoiceStatus: string;
    deliveryStatus: string;
    trackingStatus: string;
    shippingMode: string;
    packaging: string;
    vendor: string;
    serviceMode: string;
    packageDescription: string;
    manualRate: boolean;
    shipmentDate: string;
    createdAt: string;
    declaredValue: number;
    discount: number;
    profitPercentage: number;
  };
  health: {
    score: number;
    tier: "Excellent" | "Healthy" | "Watch" | "At Risk";
    isDelayed: boolean;
    isException: boolean;
    isDelivered: boolean;
    ageDays: number;
    elapsedDays: number;
    factors: HealthFactor[];
  };
  kpis: {
    revenue: number;
    vendorCost: number;
    grossProfit: number;
    grossMarginPct: number;
    markupPct: number;
    actualWeightKg: number;
    volumetricWeightKg: number;
    chargeableWeightKg: number;
    totalCbm: number;
    totalPieces: number;
    isVolumetricBilled: boolean;
    densityLabel: string;
    revPerKg: number;
    costPerKg: number;
    profitPerKg: number;
    revPerPiece: number;
    customerPaidAmount: number;
    customerDueAmount: number;
    customerPaymentPct: number;
    vendorPaidAmount: number;
    vendorDueAmount: number;
    declaredValue: number;
    discount: number;
    transitDays: number | null;
  };
  deltas: {
    vsLaneRevPerKgPct: number | null;
    vsLaneMarginPct: number | null;
    vsCustomerCostPct: number | null;
    vsVendorMarginPct: number | null;
  };
  charges: ChargeComponent[];
  benchmarks: {
    lane: BenchmarkMetric;
    customer: BenchmarkMetric;
    vendor: BenchmarkMetric;
  };
  laneTrend: Array<{
    key: string;
    label: string;
    revenue: number;
    profit: number;
    shipments: number;
    avgRevPerKg: number;
  }>;
  milestones: MilestoneStep[];
  trackingHistory: TrackingEvent[];
  packages: ParsedPackage[];
  invoices: {
    customer: Shipment360Invoice | null;
    vendor: Shipment360Invoice | null;
  };
  payments: Shipment360Payment[];
  notes: Shipment360Note[];
  insights: ShipmentInsight[];
  relatedShipments: Shipment360Related[];
  parties: {
    customer: {
      id: number;
      CompanyName: string;
      PersonName: string;
      Email: string;
      Phone: string;
      City: string;
      Country: string;
      Address: string;
      ActiveStatus: string;
      currentBalance: number;
    } | null;
    recipient: {
      id: number;
      CompanyName: string;
      PersonName: string;
      Email: string;
      Phone: string;
      City: string;
      State: string;
      Zip: string;
      Country: string;
      Address: string;
      isRemoteArea: boolean;
    } | null;
    vendor: {
      id: number;
      CompanyName: string;
      PersonName: string;
      Email: string;
      Phone: string;
      City: string;
      Country: string;
      Address: string;
    } | null;
  };
  organization: {
    name: string;
    currency: string;
  };
  generatedAt: string;
}

export function formatMoney(value: number, currency: string): string {
  const num = Number.isFinite(value) ? value : 0;
  const abs = Math.abs(num);
  const sign = num < 0 ? "-" : "";
  const hasDecimals = Math.abs(abs - Math.round(abs)) > 0.004;
  return `${sign}${currency} ${abs.toLocaleString("en-US", {
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: hasDecimals ? 2 : 0,
  })}`;
}

export function formatCompact(value: number): string {
  const abs = Math.abs(value || 0);
  const sign = value < 0 ? "-" : "";
  if (abs >= 1_000_000_000) return `${sign}${(abs / 1_000_000_000).toFixed(2)}B`;
  if (abs >= 1_000_000) return `${sign}${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `${sign}${(abs / 1_000).toFixed(abs >= 10_000 ? 0 : 1)}K`;
  return `${sign}${Math.round(abs).toLocaleString()}`;
}

export function formatDateShort(dateStr: string | null | undefined): string {
  if (!dateStr) return "—";
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return String(dateStr);
  return d.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export function formatDateTime(dateStr: string | null | undefined): string {
  if (!dateStr) return "—";
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return String(dateStr);
  return d.toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatDwellHours(hours: number | null | undefined): string {
  if (hours == null || !Number.isFinite(hours)) return "";
  if (hours < 1) return `${Math.max(1, Math.round(hours * 60))}m`;
  if (hours < 48) return `${hours.toFixed(1)}h`;
  return `${(hours / 24).toFixed(1)}d`;
}
