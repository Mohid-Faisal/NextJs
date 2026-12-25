import type {
  BenchmarkMetric, ChargeComponent, HealthFactor, MilestoneStep,
  ParsedPackage, ShipmentInsight, TrackingEvent,
} from "@/lib/shipments/shipment360";
import type {
  Entity360BaseInvoice, Entity360BasePayment, Entity360BaseShipment,
  Entity360Org, Entity360PartyContact,
} from "@/components/shared/entity360/utils";

export {
  formatMoneySmart as formatMoney, formatCompact, formatDateShort, formatDateTime, formatDwellHours,
} from "@/components/shared/entity360/utils";

export interface Shipment360Invoice extends Entity360BaseInvoice { profile: string; paymentPct: number; }
export interface Shipment360Payment extends Entity360BasePayment { transactionType: string; }

export interface Shipment360Note {
  id: number; number: string; kind: "CREDIT_NOTE" | "DEBIT_NOTE"; type: string;
  amount: number; date: string; description: string | null; currency: string;
}

export interface Shipment360Related extends Entity360BaseShipment { senderName: string; recipientName: string; }

export interface Shipment360Data {
  shipment: {
    id: number; trackingId: string; invoiceNumber: string | null; referenceNumber: string;
    agency: string | null; office: string | null; senderName: string; senderAddress: string;
    recipientName: string; recipientAddress: string; destination: string; destinationName: string;
    deliveryTime: string | null; invoiceStatus: string; deliveryStatus: string; trackingStatus: string;
    shippingMode: string; packaging: string; vendor: string; serviceMode: string;
    packageDescription: string; manualRate: boolean; shipmentDate: string; createdAt: string;
    declaredValue: number; discount: number; profitPercentage: number;
  };
  health: {
    score: number; tier: "Excellent" | "Healthy" | "Watch" | "At Risk";
    isDelayed: boolean; isException: boolean; isDelivered: boolean;
    ageDays: number; elapsedDays: number; factors: HealthFactor[];
  };
  kpis: {
    revenue: number; vendorCost: number; grossProfit: number; grossMarginPct: number; markupPct: number;
    actualWeightKg: number; volumetricWeightKg: number; chargeableWeightKg: number;
    totalCbm: number; totalPieces: number; isVolumetricBilled: boolean; densityLabel: string;
    revPerKg: number; costPerKg: number; profitPerKg: number; revPerPiece: number;
    customerPaidAmount: number; customerDueAmount: number; customerPaymentPct: number;
    vendorPaidAmount: number; vendorDueAmount: number; declaredValue: number;
    discount: number; transitDays: number | null;
  };
  deltas: {
    vsLaneRevPerKgPct: number | null; vsLaneMarginPct: number | null;
    vsCustomerCostPct: number | null; vsVendorMarginPct: number | null;
  };
  charges: ChargeComponent[];
  benchmarks: { lane: BenchmarkMetric; customer: BenchmarkMetric; vendor: BenchmarkMetric };
  laneTrend: Array<{ key: string; label: string; revenue: number; profit: number; shipments: number; avgRevPerKg: number }>;
  milestones: MilestoneStep[];
  trackingHistory: TrackingEvent[];
  packages: ParsedPackage[];
  invoices: { customer: Shipment360Invoice | null; vendor: Shipment360Invoice | null };
  payments: Shipment360Payment[];
  notes: Shipment360Note[];
  insights: ShipmentInsight[];
  relatedShipments: Shipment360Related[];
  parties: {
    customer: (Entity360PartyContact & { ActiveStatus: string; currentBalance: number }) | null;
    recipient: (Entity360PartyContact & { State: string; Zip: string; isRemoteArea: boolean }) | null;
    vendor: Entity360PartyContact | null;
  };
  organization: Entity360Org;
  generatedAt: string;
}
