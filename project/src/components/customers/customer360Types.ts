import type {
  AgingBucket, BreakdownItem, Customer360Deltas, Customer360Kpis, Customer360Period,
  DocumentHealth, HealthFactor, InsightItem, RecipientMetric, TimeSeriesPoint,
} from "@/lib/customers/customer360";
import type {
  Entity360BaseInvoice, Entity360BasePayment, Entity360BaseShipment,
  Entity360Org, Entity360PartyContact,
} from "@/components/shared/entity360/utils";

export {
  formatMoneyWhole as formatMoney, formatCompact, formatDateShort, formatRelativeDays, getInitials,
} from "@/components/shared/entity360/utils";

interface Customer360ShipmentBase extends Entity360BaseShipment { packaging: string; totalPackages: number; }
export interface Customer360ShipmentSent extends Customer360ShipmentBase { recipientName: string; vendorCost: number; }
export interface Customer360ShipmentReceived extends Customer360ShipmentBase { senderName: string; }

export interface Customer360Invoice extends Entity360BaseInvoice {
  trackingNumber: string | null; destination: string; destinationName: string;
  weight: number; vendorCost: number; profit: number; shipmentId: number | null;
}

export interface Customer360Payment extends Entity360BasePayment { category: string; }

export interface Customer360CreditNote {
  id: number; creditNoteNumber: string; type: string; amount: number;
  date: string; description: string | null; currency: string;
}

export interface Customer360Transaction {
  id: number; type: string; amount: number; description: string;
  reference: string | null; invoice: string | null;
  previousBalance: number; newBalance: number; createdAt: string;
}

export interface Customer360Data {
  customer: Entity360PartyContact & {
    DocumentType: string; DocumentNumber: string; DocumentExpiry: string | null;
    CountryName: string; State: string; Zip: string; ActiveStatus: string;
    currentBalance: number; creditLimit: number; createdAt: string;
    documentHealth: DocumentHealth;
  };
  organization: Entity360Org;
  period: { key: Customer360Period; label: string; from: string | null; to: string };
  lifetime: {
    totalSentShipments: number; totalReceivedShipments: number; totalRevenue: number;
    firstShipmentDate: string | null; lastShipmentDate: string | null;
    daysSinceLastShipment: number | null; avgOrderCadenceDays: number | null;
    nextExpectedOrderDate: string | null; lastPaymentDate: string | null;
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
    destinations: BreakdownItem[]; serviceModes: BreakdownItem[];
    packagingTypes: BreakdownItem[]; vendors: BreakdownItem[];
    deliveryStatuses: BreakdownItem[]; invoiceStatuses: BreakdownItem[];
    paymentModes: BreakdownItem[];
  };
  aging: { buckets: AgingBucket[]; totalOpen: number; overdueCount: number; overdueAmount: number };
  insights: InsightItem[];
  recipients: RecipientMetric[];
  records: {
    sentShipments: Customer360ShipmentSent[]; receivedShipments: Customer360ShipmentReceived[];
    invoices: Customer360Invoice[]; payments: Customer360Payment[];
    creditNotes: Customer360CreditNote[]; transactions: Customer360Transaction[];
  };
  generatedAt: string;
}
