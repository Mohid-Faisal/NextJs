const kv = (rows: readonly (readonly [string, string])[]) =>
  rows.map(([value, label]) => ({ value, label }));

export const PROVIDER_TYPES = kv([
  ["COURIER", "Courier Company"],
  ["FREIGHT_FORWARDER", "Freight Forwarder"],
  ["CARGO_AGENT", "Cargo Agent"],
  ["AIRLINE", "Airline / Air Cargo Carrier"],
  ["SHIPPING_LINE", "Shipping Line"],
  ["TRANSPORT_OPERATOR", "Transport & Trucking Operator"],
  ["LOGISTICS_3PL", "3PL Logistics Provider"],
  ["CUSTOMS_BROKER", "Customs Broker & Clearance"],
]);

export const CUSTOMER_SEGMENTS = [
  { value: "B2B_EXPORTER", label: "Exporter", customerType: "B2B" },
  { value: "B2B_IMPORTER", label: "Importer", customerType: "B2B" },
  { value: "ECOMMERCE", label: "E-Commerce Business", customerType: "B2B" },
  { value: "B2B_ENTERPRISE", label: "B2B Enterprise", customerType: "B2B" },
  { value: "INDIVIDUAL_B2C", label: "Individual / B2C", customerType: "B2C" },
] as const;

export const SHIPMENT_STAGES = kv([
  ["AWARDED", "Awarded"], ["BOOKING_CONFIRMED", "Booking Confirmed"],
  ["PICKED_UP", "Cargo Picked Up"], ["CUSTOMS_EXPORT", "Export Customs Cleared"],
  ["IN_TRANSIT", "In International Transit"], ["CUSTOMS_IMPORT", "Import Customs Cleared"],
  ["OUT_FOR_DELIVERY", "Out for Delivery"], ["DELIVERED", "Delivered"],
]);

export const SUPPORTED_CURRENCIES = [
  "USD", "EUR", "GBP", "AED", "SAR", "PKR", "CNY", "SGD", "CAD", "AUD", "TRY", "INR",
] as const;
export type SupportedCurrency = (typeof SUPPORTED_CURRENCIES)[number];

export type JourneyEvent = {
  stage: string; location?: string | null; note: string; actorName: string; createdAt: string;
};

export const SERVICE_MODES = kv([
  ["COURIER_PARCEL", "International Courier / Express"], ["AIR_FREIGHT", "Air Freight"],
  ["SEA_FCL", "Sea Freight FCL"], ["SEA_LCL", "Sea Freight LCL"],
  ["ROAD_FREIGHT", "Road Freight"], ["RAIL_FREIGHT", "Rail Freight"],
  ["CUSTOMS_CLEARANCE", "Customs Clearance"], ["WAREHOUSING", "Warehousing"],
  ["DOOR_TO_DOOR", "Door-to-Door Logistics"], ["ECOMMERCE_FULFILLMENT", "E-commerce Fulfilment"],
]);

export const INCOTERMS = ["DDP", "DAP", "CIF", "FOB", "EXW", "FCA", "CPT", "CIP"] as const;

export const RFQ_VISIBILITIES = kv([
  ["PUBLIC", "Public Marketplace"],
  ["PRIVATE", "Private (Verified Only)"],
  ["INVITE_ONLY", "Invitation Only"],
]);

export type RfqAttachment = { name: string; size: number; type: string; dataUrl?: string };

export const GLOBAL_REGIONS = [
  "Global", "South Asia", "Middle East & GCC", "Europe",
  "North America", "Asia-Pacific", "Africa", "Latin America",
] as const;

export const MARKETPLACE_COUNTRIES = (
  [
    ["Pakistan", "PK", "South Asia"], ["United Arab Emirates", "AE", "Middle East & GCC"],
    ["Saudi Arabia", "SA", "Middle East & GCC"], ["Qatar", "QA", "Middle East & GCC"],
    ["United Kingdom", "GB", "Europe"], ["Germany", "DE", "Europe"],
    ["Netherlands", "NL", "Europe"], ["Spain", "ES", "Europe"], ["Turkey", "TR", "Europe"],
    ["United States", "US", "North America"], ["Canada", "CA", "North America"],
    ["China", "CN", "Asia-Pacific"], ["Singapore", "SG", "Asia-Pacific"],
    ["Malaysia", "MY", "Asia-Pacific"], ["Australia", "AU", "Asia-Pacific"],
    ["Nigeria", "NG", "Africa"], ["Kenya", "KE", "Africa"], ["South Africa", "ZA", "Africa"],
  ] as const
).map(([name, code, region]) => ({ name, code, region }));

export const CARGO_TYPES = [
  "Commercial Electronics", "Documents & Express Parcels", "Textiles & Apparel",
  "Industrial Machinery & Parts", "E-Commerce Fulfillment", "Healthcare & Pharma",
  "Household & Personal Effects", "General Palletized Cargo",
] as const;

export type VendorReview = {
  id: string; authorName: string; company?: string | null; rating: number; comment: string; createdAt: string;
};

export const PRICE_RANGE_TIERS = kv([
  ["ECONOMY", "Economy / Budget"],
  ["MID_MARKET", "Competitive / Mid-Market"],
  ["PREMIUM", "Premium Express"],
]);

export type SubscriptionTier = "FREE" | "PRO" | "ENTERPRISE";

export type MarketplacePlanTier = {
  id: number; tier: SubscriptionTier; name: string; tagline: string;
  monthlyPrice: number; annualPrice: number; currency: string;
  monthlyRfqLimit: number; maxEmployees: number; payPerLeadPrice: number;
  featuredListingPrice: number; featuredRfqPrice: number; commissionPct: number;
  featuredListingIncluded: boolean; priorityQuotation: boolean; analyticsAccess: boolean;
  apiAccess: boolean; automationAccess: boolean; premiumSupport: boolean;
  features: string[]; isActive: boolean;
};

export type PublicVendor = {
  id: number; organizationId: number | null; accountSource: "SAAS" | "GUEST";
  companyName: string; providerType: string; country: string; countryCode: string;
  city: string; headquarters: string; operatingCountries: string[];
  serviceModes: string[]; regionsServed: string[];
  website: string | null; logoUrl: string | null; contactEmail: string; contactPhone: string | null;
  registrationNumber: string | null; yearsInOperation: number; responseRatePct: number;
  avgResponseHours: number; serviceAvailability: string; priceRangeTier: string;
  typicalDeliveryDays: string; reviews: VendorReview[]; description: string;
  verified: boolean; rating: number; completedShipments: number;
  subscriptionTier: string; billingCycle: string; isFeatured: boolean;
  leadCredits: number; quoteCount?: number;
};

export type PublicMarketplaceMessage = {
  id: number; inquiryId: number; senderType: "CUSTOMER" | "VENDOR"; senderName: string;
  vendorId: number | null; quoteId: number | null; shipmentRef: string | null;
  message: string; attachments: RfqAttachment[]; isRead: boolean; readAt: string | null; createdAt: string;
};

export type MarketplaceNotificationItem = {
  id: number; inquiryId: number | null; vendorId: number | null; quoteId: number | null;
  category: string; title: string; body: string; actionUrl: string | null;
  isRead: boolean; createdAt: string;
};

export type NotificationPreference = {
  email: string; whatsappNumber: string | null; emailEnabled: boolean; whatsappEnabled: boolean;
  inAppEnabled: boolean; rfqUpdates: boolean; quoteUpdates: boolean; messageUpdates: boolean;
};

export type PublicQuote = {
  id: number; inquiryId: number; vendorId: number; price: number; currency: string;
  transitDaysMin: number; transitDaysMax: number; validUntil: string | null;
  serviceIncluded: string; customsIncluded: boolean; insuranceIncluded: boolean;
  notes: string; status: string; isPriority: boolean; commissionPct: number;
  counterPrice: number | null; counterNote: string | null; negotiationStatus: string;
  revisedAt: string | null; createdAt: string;
  vendor: Pick<
    PublicVendor,
    "id" | "companyName" | "providerType" | "country" | "countryCode" | "city" | "verified" | "rating" | "completedShipments"
  >;
  vendorContact?: { email: string; phone: string | null; website: string | null } | null;
};

export type PublicInquiry = {
  id: number; referenceCode: string; customerType: string; customerSegment: string;
  customerName: string; companyName: string | null; serviceMode: string; cargoType: string;
  originCountry: string; originCity: string; originPostalCode: string | null;
  destinationCountry: string; destinationCity: string; destinationPostalCode: string | null;
  pickupRequired: boolean; deliveryRequired: boolean; weightKg: number;
  lengthCm: number | null; widthCm: number | null; heightCm: number | null;
  chargeableWeightKg: number | null; volumeCbm: number | null; pieces: number;
  incoterm: string; targetDate: string | null; preferredDeliveryTime: string | null;
  expiresAt: string | null; visibility: string; invitedVendorEmails: string[];
  insuranceRequired: boolean; customsRequired: boolean; specialHandling: string | null;
  attachments: RfqAttachment[]; budgetMax: number | null; currency: string; notes: string;
  status: string; isFeatured: boolean; awardedQuoteId: number | null; shipmentStage: string;
  trackingReference: string | null; journeyEvents: JourneyEvent[]; viewCount: number;
  createdAt: string; accountSource: "SAAS" | "GUEST"; canManage: boolean;
  customerContact?: { email: string; phone: string | null } | null;
  quotes: PublicQuote[]; messages: PublicMarketplaceMessage[];
};

export type MarketplaceStats = {
  openInquiries: number; totalInquiries: number; pendingQuotations: number;
  totalVendors: number; verifiedVendors: number; activeCustomers: number;
  countriesCovered: number; totalQuotes: number; activeShipments: number;
  completedShipments: number; totalFreightValueUsd: number; avgQuotesPerRfq: number;
};

export type DashboardAnalytics = {
  monthlyTrends: { month: string; rfqs: number; awarded: number; quotes: number }[];
  modeDistribution: { mode: string; label: string; count: number; pct: number }[];
  countryBreakdown: { country: string; count: number }[];
  topProviders: {
    id: number; companyName: string; country: string; countryCode: string;
    rating: number; completedShipments: number; quoteCount: number; verified: boolean;
  }[];
  recentActivities: {
    id: number; referenceCode: string; route: string; status: string; serviceMode: string; createdAt: string;
  }[];
  latestQuotes: {
    id: number; inquiryId: number; referenceCode: string; vendorName: string;
    price: number; currency: string; status: string; createdAt: string;
  }[];
  recentAwards: { id: number; referenceCode: string; route: string; shipmentStage: string; createdAt: string }[];
  pendingActions: { id: number; referenceCode: string; route: string; quoteCount: number; status: string }[];
};

export type PaginatedResult<T> = {
  items: T[]; total: number; page: number; pageSize: number; totalPages: number;
};

export type MarketplaceSnapshot = {
  stats: MarketplaceStats;
  analytics?: DashboardAnalytics;
  plans?: MarketplacePlanTier[];
  inquiries: PublicInquiry[];
  vendors: PublicVendor[];
  currentVendor: PublicVendor | null;
};

const labelOf = (items: readonly { value: string; label: string }[], value: string) =>
  items.find((i) => i.value === value)?.label ?? value;

export const getProviderTypeLabel = (v: string) => labelOf(PROVIDER_TYPES, v);
export const getCustomerSegmentLabel = (v: string) => labelOf(CUSTOMER_SEGMENTS, v);
export const getShipmentStageLabel = (v: string) => labelOf(SHIPMENT_STAGES, v);
export const getServiceModeLabel = (v: string) => labelOf(SERVICE_MODES, v);

type ListingDayBucket = "today" | "yesterday" | "week" | "month" | "older";

export function getListingDayInfo(createdAtIso: string): { label: string; bucket: ListingDayBucket } {
  const created = new Date(createdAtIso);
  if (Number.isNaN(created.getTime())) return { label: "Recent", bucket: "older" };

  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfCreated = new Date(created.getFullYear(), created.getMonth(), created.getDate()).getTime();
  const diffDays = Math.round((startOfToday - startOfCreated) / 86_400_000);

  if (diffDays <= 0) return { label: "Today", bucket: "today" };
  if (diffDays === 1) return { label: "Yesterday", bucket: "yesterday" };
  if (diffDays <= 6) return { label: "This Week", bucket: "week" };
  if ((created.getFullYear() === now.getFullYear() && created.getMonth() === now.getMonth()) || diffDays <= 30) {
    return { label: "This Month", bucket: "month" };
  }
  return {
    label: created.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }),
    bucket: "older",
  };
}
