import { defineStateMachine } from "./core";

export const TRACKING_STATUS_VALUES = [
  "Booked",
  "Picked Up",
  "In Transit",
  "Arrived at Destination",
  "Out for Delivery",
  "Delivered",
] as const;

export type TrackingStatus = (typeof TRACKING_STATUS_VALUES)[number];

/**
 * Forward-only shipment tracking progression matching `TRACKING_STATUSES` in
 * `src/lib/shipments/shipmentService.ts`. Intermediate stages may be skipped
 * when carriers jump milestones (e.g. Booked -> In Transit).
 * `Delivered` is terminal for forward status appends.
 */
export const TRACKING_STATUS_MACHINE = defineStateMachine<TrackingStatus>({
  name: "TrackingStatus",
  states: TRACKING_STATUS_VALUES,
  transitions: {
    Booked: ["Picked Up", "In Transit", "Arrived at Destination", "Out for Delivery", "Delivered"],
    "Picked Up": ["In Transit", "Arrived at Destination", "Out for Delivery", "Delivered"],
    "In Transit": ["Arrived at Destination", "Out for Delivery", "Delivered"],
    "Arrived at Destination": ["Out for Delivery", "Delivered"],
    "Out for Delivery": ["Delivered"],
    Delivered: [],
  },
});

export const STANDARD_DELIVERY_STATUSES = [
  "Pending",
  "Booked",
  "Picked Up",
  "In Transit",
  "Arrived at Destination",
  "Out for Delivery",
  "On Hold",
  "Delivered",
  "Returned",
  "Cancelled",
] as const;

export type StandardDeliveryStatus = (typeof STANDARD_DELIVERY_STATUSES)[number];

/**
 * Standard shipment delivery status transitions. Note: organizations may define
 * additional custom statuses in the `DeliveryStatus` table; callers should
 * guard standard statuses without rejecting unknown custom org labels.
 */
export const DELIVERY_STATUS_MACHINE = defineStateMachine<StandardDeliveryStatus>({
  name: "DeliveryStatus",
  states: STANDARD_DELIVERY_STATUSES,
  transitions: {
    Pending: ["Booked", "Picked Up", "In Transit", "Arrived at Destination", "Out for Delivery", "On Hold", "Delivered", "Cancelled"],
    Booked: ["Picked Up", "In Transit", "Arrived at Destination", "Out for Delivery", "On Hold", "Delivered", "Cancelled"],
    "Picked Up": ["In Transit", "Arrived at Destination", "Out for Delivery", "On Hold", "Delivered", "Returned", "Cancelled"],
    "In Transit": ["Arrived at Destination", "Out for Delivery", "On Hold", "Delivered", "Returned", "Cancelled"],
    "Arrived at Destination": ["Out for Delivery", "On Hold", "Delivered", "Returned", "Cancelled"],
    "Out for Delivery": ["In Transit", "On Hold", "Delivered", "Returned", "Cancelled"],
    "On Hold": ["Pending", "Booked", "Picked Up", "In Transit", "Arrived at Destination", "Out for Delivery", "Delivered", "Returned", "Cancelled"],
    Delivered: [],
    Returned: [],
    Cancelled: [],
  },
});

export const COS_STATES = ["pending_cost", "cost_confirmed"] as const;
export type CosState = (typeof COS_STATES)[number];

/**
 * Vendor Cost of Sales (`cosPending`) lifecycle.
 * Option A keeps vendor bills at 0 / "Pending Cost" while `pending_cost`, and
 * supports toggling back to `pending_cost` during shipment edit if a cost must
 * be retracted and re-confirmed.
 */
export const COS_STATUS_MACHINE = defineStateMachine<CosState>({
  name: "CosStatus",
  states: COS_STATES,
  transitions: {
    pending_cost: ["cost_confirmed"],
    cost_confirmed: ["pending_cost"],
  },
});

export function toCosState(cosPending: boolean | null | undefined): CosState {
  return cosPending ? "pending_cost" : "cost_confirmed";
}

export function isCosPostable(state: CosState): boolean {
  return state === "cost_confirmed";
}
