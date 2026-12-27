import { defineStateMachine } from "./core";

export const SUBSCRIPTION_STATUSES = [
  "pending",
  "trialing",
  "active",
  "past_due",
  "canceled",
] as const;

export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number];

export const SUBSCRIPTION_STATUS_MACHINE = defineStateMachine<SubscriptionStatus>({
  name: "SubscriptionStatus",
  states: SUBSCRIPTION_STATUSES,
  transitions: {
    pending: ["trialing", "active", "canceled"],
    trialing: ["pending", "active", "past_due", "canceled"],
    active: ["past_due", "canceled"],
    past_due: ["active", "canceled"],
    canceled: ["pending", "active"],
  },
});

export function isSubscriptionInactive(status: string | null | undefined): boolean {
  return status === "past_due" || status === "canceled";
}

export const ORGANIZATION_STATUSES = [
  "pending",
  "trial",
  "active",
  "suspended",
] as const;

export type OrganizationStatus = (typeof ORGANIZATION_STATUSES)[number];

export const ORGANIZATION_STATUS_MACHINE = defineStateMachine<OrganizationStatus>({
  name: "OrganizationStatus",
  states: ORGANIZATION_STATUSES,
  transitions: {
    pending: ["trial", "active", "suspended"],
    trial: ["pending", "active", "suspended"],
    active: ["trial", "suspended"],
    suspended: ["active", "trial"],
  },
});

export const PAYMENT_PROOF_STATUSES = [
  "pending",
  "approved",
  "rejected",
] as const;

export type PaymentProofStatus = (typeof PAYMENT_PROOF_STATUSES)[number];

/**
 * Manual & Safepay payment proof review lifecycle:
 * `pending` can be reviewed once to `approved` or `rejected`. Both are terminal.
 */
export const PAYMENT_PROOF_STATUS_MACHINE = defineStateMachine<PaymentProofStatus>({
  name: "PaymentProofStatus",
  states: PAYMENT_PROOF_STATUSES,
  transitions: {
    pending: ["approved", "rejected"],
    approved: [],
    rejected: [],
  },
});

export const USER_STATUSES = [
  "INVITED",
  "PENDING",
  "PENDING_VERIFICATION",
  "PENDING_PLAN_SELECTION",
  "PENDING_APPROVAL",
  "PENDING_2FA",
  "ACTIVE",
  "INACTIVE",
  "SUSPENDED",
  "DEACTIVATED",
  "REJECTED",
] as const;

export type UserStatus = (typeof USER_STATUSES)[number];

/**
 * Normalizes dynamic DB user status values such as
 * `PENDING_VERIFICATION_<code>_<expiresAt>` and `PENDING_2FA_<code>_<ts>`
 * into their canonical `UserStatus` state.
 */
export function normalizeUserStatus(raw: string): UserStatus | null {
  const upper = raw.trim().toUpperCase();
  if (upper.startsWith("PENDING_VERIFICATION_")) return "PENDING_VERIFICATION";
  if (upper.startsWith("PENDING_2FA_")) return "PENDING_2FA";
  if (upper.startsWith("INVITED")) return "INVITED";
  if ((USER_STATUSES as readonly string[]).includes(upper)) return upper as UserStatus;
  return null;
}

export const USER_STATUS_MACHINE = defineStateMachine<UserStatus>({
  name: "UserStatus",
  states: USER_STATUSES,
  normalize: normalizeUserStatus,
  transitions: {
    INVITED: ["PENDING_VERIFICATION", "ACTIVE", "INACTIVE", "DEACTIVATED"],
    PENDING: ["PENDING_VERIFICATION", "PENDING_PLAN_SELECTION", "PENDING_APPROVAL", "ACTIVE", "REJECTED"],
    PENDING_VERIFICATION: ["PENDING_PLAN_SELECTION", "PENDING_APPROVAL", "ACTIVE", "REJECTED"],
    PENDING_PLAN_SELECTION: ["PENDING_APPROVAL", "ACTIVE", "REJECTED"],
    PENDING_APPROVAL: ["ACTIVE", "REJECTED"],
    PENDING_2FA: ["ACTIVE", "SUSPENDED", "DEACTIVATED"],
    ACTIVE: ["PENDING_2FA", "INACTIVE", "SUSPENDED", "DEACTIVATED"],
    INACTIVE: ["ACTIVE", "SUSPENDED", "DEACTIVATED"],
    SUSPENDED: ["ACTIVE", "DEACTIVATED"],
    DEACTIVATED: ["ACTIVE"],
    REJECTED: [],
  },
});
