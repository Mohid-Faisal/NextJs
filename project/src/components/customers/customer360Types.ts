import type {
  AgingBucket,
  BreakdownItem,
  Customer360Deltas,
  Customer360Kpis,
  Customer360Period,
  DocumentHealth,
  HealthFactor,
  InsightItem,
  RecipientMetric,
  TimeSeriesPoint,
} from "@/lib/customers/customer360";

export interface Customer360ShipmentSent {
  id: number;
  trackingId: string;
  invoiceNumber: string | null;
  recipientName: string;
  destination: string;
  destinationName: string;
  vendor: string;
  serviceMode: string;
  packaging: string;
  weight: number;
  totalPackages: number;
  totalCost: number;
  vendorCost: number;
  shipmentDate: string;
  deliveryStatus: string;
  invoiceStatus: string;
}

export interface Customer360ShipmentReceived {
  id: number;
  trackingId: string;
  invoiceNumber: string | null;
  senderName: string;
  destination: string;
  destinationName: string;
  vendor: string;
  serviceMode: string;
  packaging: string;
  weight: number;
  totalPackages: number;
  totalCost: number;
  shipmentDate: string;
  deliveryStatus: string;
  invoiceStatus: string;
}

export interface Customer360Invoice {
  id: number;
  invoiceNumber: string;
  invoiceDate: string;
  trackingNumber: string | null;
  destination: string;
  destinationName: string;
  weight: number;
  status: string;
  totalAmount: number;
  paidAmount: number;
  dueAmount: number;
  vendorCost: number;
  profit: number;
  currency: string;
  shipmentId: number | null;
  ageDays: number;
  isOverdue: boolean;
}

export interface Customer360Payment {
  id: number;
  date: string;
  amount: number;
  mode: string;
  reference: string | null;
  invoice: string | null;
  description: string | null;
  category: string;
}

export interface Customer360CreditNote {
  id: number;
  creditNoteNumber: string;
  type: string;
  amount: number;
  date: string;
  description: string | null;
  currency: string;
}

export interface Customer360Transaction {
  id: number;
  type: string;
  amount: number;
  description: string;
  reference: string | null;
  invoice: string | null;
  previousBalance: number;
  newBalance: number;
  createdAt: string;
}

export interface Customer360Data {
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
    CountryName: string;
    State: string;
    City: string;
    Zip: string;
    Address: string;
    ActiveStatus: string;
    currentBalance: number;
    creditLimit: number;
    createdAt: string;
    documentHealth: DocumentHealth;
  };
  organization: {
    name: string;
    currency: string;
  };
  period: {
    key: Customer360Period;
    label: string;
    from: string | null;
    to: string;
  };
  lifetime: {
    totalSentShipments: number;
    totalReceivedShipments: number;
    totalRevenue: number;
    firstShipmentDate: string | null;
    lastShipmentDate: string | null;
    daysSinceLastShipment: number | null;
    avgOrderCadenceDays: number | null;
    nextExpectedOrderDate: string | null;
    lastPaymentDate: string | null;
    lastPaymentAmount: number | null;
  };
  health: {
    score: number;
    tier: "Excellent" | "Healthy" | "Watch" | "At Risk" | "New";
    segment: "VIP" | "Growth" | "Steady" | "At Risk" | "Dormant" | "New";
    churnRisk: "Low" | "Medium" | "High";
    factors: HealthFactor[];
  };
  kpis: Customer360Kpis;
  deltas: Customer360Deltas;
  timeSeries: TimeSeriesPoint[];
  breakdowns: {
    destinations: BreakdownItem[];
    serviceModes: BreakdownItem[];
    packagingTypes: BreakdownItem[];
    vendors: BreakdownItem[];
    deliveryStatuses: BreakdownItem[];
    invoiceStatuses: BreakdownItem[];
    paymentModes: BreakdownItem[];
  };
  aging: {
    buckets: AgingBucket[];
    totalOpen: number;
    overdueCount: number;
    overdueAmount: number;
  };
  insights: InsightItem[];
  recipients: RecipientMetric[];
  records: {
    sentShipments: Customer360ShipmentSent[];
    receivedShipments: Customer360ShipmentReceived[];
    invoices: Customer360Invoice[];
    payments: Customer360Payment[];
    creditNotes: Customer360CreditNote[];
    transactions: Customer360Transaction[];
  };
  generatedAt: string;
}

export function formatMoney(value: number, currency: string): string {
  const abs = Math.abs(value || 0);
  const sign = value < 0 ? "-" : "";
  return `${sign}${currency} ${Math.round(abs).toLocaleString()}`;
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

export function formatRelativeDays(days: number | null | undefined): string {
  if (days == null) return "No shipments yet";
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 30) return `${days}d ago`;
  if (days < 365) return `${Math.floor(days / 30)}mo ago`;
  return `${(days / 365).toFixed(1)}y ago`;
}

export function getInitials(name: string): string {
  const parts = (name || "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "C";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}
