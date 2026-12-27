import { defineStateMachine } from "./core";

export const MARKETPLACE_INQUIRY_STATUSES = [
  "DRAFT",
  "PENDING_VERIFICATION",
  "OPEN",
  "QUOTED",
  "AWARDED",
  "CLOSED",
  "CANCELLED",
  "EXPIRED",
] as const;

export type MarketplaceInquiryStatus = (typeof MARKETPLACE_INQUIRY_STATUSES)[number];

/**
 * Marketplace RFQ / inquiry lifecycle matching `inquiries/route.ts`,
 * `verify/route.ts`, `quotes/route.ts`, `award/route.ts`, `inquiries/[id]/route.ts`,
 * and `automation/route.ts`.
 * `AWARDED` cannot revert to OPEN/QUOTED/DRAFT/CANCELLED/EXPIRED.
 */
export const MARKETPLACE_INQUIRY_MACHINE = defineStateMachine<MarketplaceInquiryStatus>({
  name: "MarketplaceInquiryStatus",
  states: MARKETPLACE_INQUIRY_STATUSES,
  transitions: {
    DRAFT: ["PENDING_VERIFICATION", "OPEN", "CANCELLED"],
    PENDING_VERIFICATION: ["OPEN", "CANCELLED", "EXPIRED"],
    OPEN: ["QUOTED", "AWARDED", "CLOSED", "CANCELLED", "EXPIRED"],
    QUOTED: ["OPEN", "AWARDED", "CLOSED", "CANCELLED", "EXPIRED"],
    AWARDED: ["CLOSED"],
    CLOSED: ["OPEN"],
    CANCELLED: ["OPEN"],
    EXPIRED: ["OPEN"],
  },
});

export const MARKETPLACE_QUOTE_STATUSES = [
  "SUBMITTED",
  "NEGOTIATING",
  "ACCEPTED",
  "DECLINED",
] as const;

export type MarketplaceQuoteStatus = (typeof MARKETPLACE_QUOTE_STATUSES)[number];

export const MARKETPLACE_QUOTE_MACHINE = defineStateMachine<MarketplaceQuoteStatus>({
  name: "MarketplaceQuoteStatus",
  states: MARKETPLACE_QUOTE_STATUSES,
  transitions: {
    SUBMITTED: ["NEGOTIATING", "ACCEPTED", "DECLINED"],
    NEGOTIATING: ["SUBMITTED", "ACCEPTED", "DECLINED"],
    ACCEPTED: [],
    DECLINED: [],
  },
});

export const MARKETPLACE_NEGOTIATION_STATUSES = [
  "NONE",
  "CUSTOMER_COUNTERED",
  "VENDOR_REVISED",
] as const;

export type MarketplaceNegotiationStatus = (typeof MARKETPLACE_NEGOTIATION_STATUSES)[number];

/**
 * Quote price negotiation turn-taking state machine.
 * Repeated counter-offers / revisions pass `{ allowSelf: true }`.
 */
export const MARKETPLACE_NEGOTIATION_MACHINE = defineStateMachine<MarketplaceNegotiationStatus>({
  name: "MarketplaceNegotiationStatus",
  states: MARKETPLACE_NEGOTIATION_STATUSES,
  transitions: {
    NONE: ["CUSTOMER_COUNTERED", "VENDOR_REVISED"],
    CUSTOMER_COUNTERED: ["VENDOR_REVISED"],
    VENDOR_REVISED: ["CUSTOMER_COUNTERED"],
  },
});

export const MARKETPLACE_FULFILLMENT_STAGES = [
  "AWARDED",
  "BOOKING_CONFIRMED",
  "PICKED_UP",
  "CUSTOMS_EXPORT",
  "IN_TRANSIT",
  "CUSTOMS_IMPORT",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
] as const;

export type MarketplaceFulfillmentStage = (typeof MARKETPLACE_FULFILLMENT_STAGES)[number];

/**
 * Post-award shipment milestone progression matching `SHIPMENT_STAGES` in
 * `src/lib/marketplace/types.ts` and `inquiries/[id]/journey/route.ts`.
 * Providers may skip intermediate milestones; `DELIVERED` is terminal.
 */
export const MARKETPLACE_FULFILLMENT_STAGE_MACHINE = defineStateMachine<MarketplaceFulfillmentStage>({
  name: "MarketplaceFulfillmentStage",
  states: MARKETPLACE_FULFILLMENT_STAGES,
  transitions: {
    AWARDED: ["BOOKING_CONFIRMED", "PICKED_UP", "CUSTOMS_EXPORT", "IN_TRANSIT", "CUSTOMS_IMPORT", "OUT_FOR_DELIVERY", "DELIVERED"],
    BOOKING_CONFIRMED: ["PICKED_UP", "CUSTOMS_EXPORT", "IN_TRANSIT", "CUSTOMS_IMPORT", "OUT_FOR_DELIVERY", "DELIVERED"],
    PICKED_UP: ["CUSTOMS_EXPORT", "IN_TRANSIT", "CUSTOMS_IMPORT", "OUT_FOR_DELIVERY", "DELIVERED"],
    CUSTOMS_EXPORT: ["IN_TRANSIT", "CUSTOMS_IMPORT", "OUT_FOR_DELIVERY", "DELIVERED"],
    IN_TRANSIT: ["CUSTOMS_IMPORT", "OUT_FOR_DELIVERY", "DELIVERED"],
    CUSTOMS_IMPORT: ["OUT_FOR_DELIVERY", "DELIVERED"],
    OUT_FOR_DELIVERY: ["DELIVERED"],
    DELIVERED: [],
  },
});

export function isInquiryOpenForBids(status: string): boolean {
  return status === "OPEN" || status === "QUOTED";
}
