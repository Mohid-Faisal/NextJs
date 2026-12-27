import { describe, expect, it } from "vitest";
import {
  assertTransition,
  asyncError,
  asyncIdle,
  asyncLoading,
  asyncSuccess,
  canTransition,
  COS_STATUS_MACHINE,
  DELIVERY_STATUS_MACHINE,
  EXCLUDED_INVOICE_STATUSES,
  getAllowedTransitions,
  InvalidTransitionError,
  INVOICE_STATUS_MACHINE,
  isAsyncError,
  isAsyncIdle,
  isAsyncLoading,
  isAsyncSuccess,
  isCosPostable,
  isInquiryOpenForBids,
  isInvoiceExcludedFromLedger,
  isInvoiceOutstanding,
  isSubscriptionInactive,
  isTerminalState,
  isValidState,
  JOURNAL_ENTRY_STATUS_MACHINE,
  MARKETPLACE_FULFILLMENT_STAGE_MACHINE,
  MARKETPLACE_INQUIRY_MACHINE,
  MARKETPLACE_NEGOTIATION_MACHINE,
  MARKETPLACE_QUOTE_MACHINE,
  normalizeUserStatus,
  ORGANIZATION_STATUS_MACHINE,
  OUTSTANDING_INVOICE_STATUSES,
  PAYMENT_PROOF_STATUS_MACHINE,
  SUBSCRIPTION_STATUS_MACHINE,
  toCosState,
  toJournalEntryState,
  TRACKING_STATUS_MACHINE,
  USER_STATUS_MACHINE,
} from "@/lib/stateMachines";

describe("core state machine primitives", () => {
  it("reports terminal states and allowed transitions accurately", () => {
    expect(isTerminalState(JOURNAL_ENTRY_STATUS_MACHINE, "POSTED")).toBe(true);
    expect(isTerminalState(JOURNAL_ENTRY_STATUS_MACHINE, "DRAFT")).toBe(false);
    expect(getAllowedTransitions(JOURNAL_ENTRY_STATUS_MACHINE, "DRAFT")).toEqual(["POSTED"]);
    expect(getAllowedTransitions(JOURNAL_ENTRY_STATUS_MACHINE, "POSTED")).toEqual([]);
  });

  it("handles self-transitions according to allowSelf option", () => {
    expect(canTransition(INVOICE_STATUS_MACHINE, "Unpaid", "Unpaid")).toBe(false);
    expect(canTransition(INVOICE_STATUS_MACHINE, "Unpaid", "Unpaid", { allowSelf: true })).toBe(true);
    expect(assertTransition(INVOICE_STATUS_MACHINE, "Paid", "Paid", { allowSelf: true })).toBe("Paid");
  });

  it("throws InvalidTransitionError with diagnostic metadata on illegal transitions", () => {
    let caught: unknown;
    try {
      assertTransition(JOURNAL_ENTRY_STATUS_MACHINE, "POSTED", "DRAFT");
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(InvalidTransitionError);
    const err = caught as InvalidTransitionError;
    expect(err.machine).toBe("JournalEntryStatus");
    expect(err.from).toBe("POSTED");
    expect(err.to).toBe("DRAFT");
    expect(err.allowed).toEqual([]);
    expect(err.statusCode).toBe(409);
  });

  it("rejects unknown states safely", () => {
    expect(isValidState(INVOICE_STATUS_MACHINE, "Unpaid")).toBe(true);
    expect(isValidState(INVOICE_STATUS_MACHINE, "Bogus")).toBe(false);
    expect(isValidState(INVOICE_STATUS_MACHINE, null)).toBe(false);
    expect(canTransition(INVOICE_STATUS_MACHINE, "Bogus", "Paid")).toBe(false);
    expect(canTransition(INVOICE_STATUS_MACHINE, "Unpaid", "Bogus")).toBe(false);
    expect(getAllowedTransitions(INVOICE_STATUS_MACHINE, "Bogus")).toEqual([]);
    expect(isTerminalState(INVOICE_STATUS_MACHINE, "Bogus")).toBe(false);
  });

  it("provides discriminated-union async state helpers", () => {
    const idle = asyncIdle<number>();
    const loading = asyncLoading<number>();
    const ok = asyncSuccess(42);
    const err = asyncError<number>("boom");

    expect(isAsyncIdle(idle)).toBe(true);
    expect(isAsyncLoading(loading)).toBe(true);
    expect(isAsyncSuccess(ok)).toBe(true);
    expect(isAsyncError(err)).toBe(true);
    if (isAsyncSuccess(ok)) expect(ok.data).toBe(42);
    if (isAsyncError(err)) expect(err.error).toBe("boom");
  });
});

describe("INVOICE_STATUS_MACHINE", () => {
  it("allows real payment, CoS confirmation, and reallocation transitions", () => {
    expect(canTransition(INVOICE_STATUS_MACHINE, "Pending Cost", "Unpaid")).toBe(true);
    expect(canTransition(INVOICE_STATUS_MACHINE, "Pending Cost", "Partial")).toBe(true);
    expect(canTransition(INVOICE_STATUS_MACHINE, "Pending Cost", "Paid")).toBe(true);
    expect(canTransition(INVOICE_STATUS_MACHINE, "Unpaid", "Partial")).toBe(true);
    expect(canTransition(INVOICE_STATUS_MACHINE, "Unpaid", "Paid")).toBe(true);
    expect(canTransition(INVOICE_STATUS_MACHINE, "Unpaid", "Overdue")).toBe(true);
    expect(canTransition(INVOICE_STATUS_MACHINE, "Partial", "Paid")).toBe(true);
    expect(canTransition(INVOICE_STATUS_MACHINE, "Paid", "Partial")).toBe(true);
    expect(canTransition(INVOICE_STATUS_MACHINE, "Paid", "Unpaid")).toBe(true);
    expect(canTransition(INVOICE_STATUS_MACHINE, "Unpaid", "Cancelled")).toBe(true);
    expect(canTransition(INVOICE_STATUS_MACHINE, "Paid", "Cancelled")).toBe(true);
  });

  it("treats Cancelled as strictly terminal", () => {
    expect(isTerminalState(INVOICE_STATUS_MACHINE, "Cancelled")).toBe(true);
    for (const target of INVOICE_STATUS_MACHINE.states) {
      expect(canTransition(INVOICE_STATUS_MACHINE, "Cancelled", target)).toBe(false);
    }
    expect(() => assertTransition(INVOICE_STATUS_MACHINE, "Cancelled", "Paid")).toThrow(InvalidTransitionError);
  });

  it("classifies outstanding and excluded statuses consistently", () => {
    for (const s of OUTSTANDING_INVOICE_STATUSES) expect(isInvoiceOutstanding(s)).toBe(true);
    expect(isInvoiceOutstanding("Paid")).toBe(false);
    expect(isInvoiceOutstanding("Cancelled")).toBe(false);
    expect(isInvoiceOutstanding("Pending Cost")).toBe(false);

    for (const s of EXCLUDED_INVOICE_STATUSES) expect(isInvoiceExcludedFromLedger(s)).toBe(true);
    expect(isInvoiceExcludedFromLedger("Unpaid")).toBe(false);
  });
});

describe("Shipment machines (tracking, delivery, cosPending)", () => {
  it("enforces forward-only progression on TRACKING_STATUS_MACHINE with skips allowed", () => {
    expect(canTransition(TRACKING_STATUS_MACHINE, "Booked", "Picked Up")).toBe(true);
    expect(canTransition(TRACKING_STATUS_MACHINE, "Booked", "In Transit")).toBe(true);
    expect(canTransition(TRACKING_STATUS_MACHINE, "Picked Up", "Delivered")).toBe(true);
    expect(canTransition(TRACKING_STATUS_MACHINE, "Out for Delivery", "Delivered")).toBe(true);

    expect(canTransition(TRACKING_STATUS_MACHINE, "In Transit", "Booked")).toBe(false);
    expect(canTransition(TRACKING_STATUS_MACHINE, "Delivered", "In Transit")).toBe(false);
    expect(isTerminalState(TRACKING_STATUS_MACHINE, "Delivered")).toBe(true);
  });

  it("supports standard delivery transitions and terminal states", () => {
    expect(canTransition(DELIVERY_STATUS_MACHINE, "Pending", "In Transit")).toBe(true);
    expect(canTransition(DELIVERY_STATUS_MACHINE, "In Transit", "On Hold")).toBe(true);
    expect(canTransition(DELIVERY_STATUS_MACHINE, "On Hold", "Delivered")).toBe(true);
    expect(canTransition(DELIVERY_STATUS_MACHINE, "Out for Delivery", "Returned")).toBe(true);
    expect(canTransition(DELIVERY_STATUS_MACHINE, "Delivered", "Cancelled")).toBe(false);
    expect(canTransition(DELIVERY_STATUS_MACHINE, "Cancelled", "In Transit")).toBe(false);
    expect(canTransition(DELIVERY_STATUS_MACHINE, "Returned", "Delivered")).toBe(false);
  });

  it("models cosPending bidirectionally with postable guard", () => {
    expect(toCosState(true)).toBe("pending_cost");
    expect(toCosState(false)).toBe("cost_confirmed");
    expect(isCosPostable("pending_cost")).toBe(false);
    expect(isCosPostable("cost_confirmed")).toBe(true);
    expect(canTransition(COS_STATUS_MACHINE, "pending_cost", "cost_confirmed")).toBe(true);
    expect(canTransition(COS_STATUS_MACHINE, "cost_confirmed", "pending_cost")).toBe(true);
  });
});

describe("Marketplace machines", () => {
  it("protects AWARDED inquiries from reverting while allowing reopen of CLOSED/CANCELLED/EXPIRED", () => {
    expect(canTransition(MARKETPLACE_INQUIRY_MACHINE, "DRAFT", "OPEN")).toBe(true);
    expect(canTransition(MARKETPLACE_INQUIRY_MACHINE, "DRAFT", "PENDING_VERIFICATION")).toBe(true);
    expect(canTransition(MARKETPLACE_INQUIRY_MACHINE, "DRAFT", "AWARDED")).toBe(false);
    expect(canTransition(MARKETPLACE_INQUIRY_MACHINE, "PENDING_VERIFICATION", "OPEN")).toBe(true);
    expect(canTransition(MARKETPLACE_INQUIRY_MACHINE, "OPEN", "QUOTED")).toBe(true);
    expect(canTransition(MARKETPLACE_INQUIRY_MACHINE, "QUOTED", "AWARDED")).toBe(true);
    expect(canTransition(MARKETPLACE_INQUIRY_MACHINE, "AWARDED", "CLOSED")).toBe(true);
    expect(canTransition(MARKETPLACE_INQUIRY_MACHINE, "AWARDED", "OPEN")).toBe(false);
    expect(canTransition(MARKETPLACE_INQUIRY_MACHINE, "AWARDED", "QUOTED")).toBe(false);
    expect(canTransition(MARKETPLACE_INQUIRY_MACHINE, "AWARDED", "CANCELLED")).toBe(false);
    expect(canTransition(MARKETPLACE_INQUIRY_MACHINE, "CLOSED", "OPEN")).toBe(true);
    expect(canTransition(MARKETPLACE_INQUIRY_MACHINE, "CANCELLED", "OPEN")).toBe(true);
    expect(canTransition(MARKETPLACE_INQUIRY_MACHINE, "EXPIRED", "OPEN")).toBe(true);
    expect(isInquiryOpenForBids("OPEN")).toBe(true);
    expect(isInquiryOpenForBids("QUOTED")).toBe(true);
    expect(isInquiryOpenForBids("AWARDED")).toBe(false);
  });

  it("models quote statuses and negotiation turn-taking", () => {
    expect(canTransition(MARKETPLACE_QUOTE_MACHINE, "SUBMITTED", "NEGOTIATING")).toBe(true);
    expect(canTransition(MARKETPLACE_QUOTE_MACHINE, "NEGOTIATING", "SUBMITTED")).toBe(true);
    expect(canTransition(MARKETPLACE_QUOTE_MACHINE, "SUBMITTED", "ACCEPTED")).toBe(true);
    expect(canTransition(MARKETPLACE_QUOTE_MACHINE, "NEGOTIATING", "DECLINED")).toBe(true);
    expect(isTerminalState(MARKETPLACE_QUOTE_MACHINE, "ACCEPTED")).toBe(true);
    expect(isTerminalState(MARKETPLACE_QUOTE_MACHINE, "DECLINED")).toBe(true);
    expect(canTransition(MARKETPLACE_QUOTE_MACHINE, "ACCEPTED", "DECLINED")).toBe(false);

    expect(canTransition(MARKETPLACE_NEGOTIATION_MACHINE, "NONE", "CUSTOMER_COUNTERED")).toBe(true);
    expect(canTransition(MARKETPLACE_NEGOTIATION_MACHINE, "CUSTOMER_COUNTERED", "VENDOR_REVISED")).toBe(true);
    expect(canTransition(MARKETPLACE_NEGOTIATION_MACHINE, "VENDOR_REVISED", "CUSTOMER_COUNTERED")).toBe(true);
    expect(canTransition(MARKETPLACE_NEGOTIATION_MACHINE, "CUSTOMER_COUNTERED", "CUSTOMER_COUNTERED")).toBe(false);
    expect(canTransition(MARKETPLACE_NEGOTIATION_MACHINE, "CUSTOMER_COUNTERED", "CUSTOMER_COUNTERED", { allowSelf: true })).toBe(true);
  });

  it("enforces forward-only fulfillment milestone progression", () => {
    expect(canTransition(MARKETPLACE_FULFILLMENT_STAGE_MACHINE, "AWARDED", "BOOKING_CONFIRMED")).toBe(true);
    expect(canTransition(MARKETPLACE_FULFILLMENT_STAGE_MACHINE, "BOOKING_CONFIRMED", "IN_TRANSIT")).toBe(true);
    expect(canTransition(MARKETPLACE_FULFILLMENT_STAGE_MACHINE, "IN_TRANSIT", "DELIVERED")).toBe(true);
    expect(canTransition(MARKETPLACE_FULFILLMENT_STAGE_MACHINE, "DELIVERED", "IN_TRANSIT")).toBe(false);
    expect(canTransition(MARKETPLACE_FULFILLMENT_STAGE_MACHINE, "CUSTOMS_IMPORT", "PICKED_UP")).toBe(false);
    expect(isTerminalState(MARKETPLACE_FULFILLMENT_STAGE_MACHINE, "DELIVERED")).toBe(true);
  });
});

describe("SaaS & Auth machines", () => {
  it("models subscription and organization lifecycles", () => {
    expect(canTransition(SUBSCRIPTION_STATUS_MACHINE, "pending", "trialing")).toBe(true);
    expect(canTransition(SUBSCRIPTION_STATUS_MACHINE, "trialing", "active")).toBe(true);
    expect(canTransition(SUBSCRIPTION_STATUS_MACHINE, "active", "past_due")).toBe(true);
    expect(canTransition(SUBSCRIPTION_STATUS_MACHINE, "past_due", "active")).toBe(true);
    expect(canTransition(SUBSCRIPTION_STATUS_MACHINE, "canceled", "active")).toBe(true);
    expect(canTransition(SUBSCRIPTION_STATUS_MACHINE, "active", "trialing")).toBe(false);
    expect(isSubscriptionInactive("past_due")).toBe(true);
    expect(isSubscriptionInactive("canceled")).toBe(true);
    expect(isSubscriptionInactive("active")).toBe(false);

    expect(canTransition(ORGANIZATION_STATUS_MACHINE, "trial", "active")).toBe(true);
    expect(canTransition(ORGANIZATION_STATUS_MACHINE, "active", "suspended")).toBe(true);
    expect(canTransition(ORGANIZATION_STATUS_MACHINE, "suspended", "active")).toBe(true);
    expect(canTransition(ORGANIZATION_STATUS_MACHINE, "suspended", "pending")).toBe(false);
  });

  it("treats payment proof decisions as terminal", () => {
    expect(canTransition(PAYMENT_PROOF_STATUS_MACHINE, "pending", "approved")).toBe(true);
    expect(canTransition(PAYMENT_PROOF_STATUS_MACHINE, "pending", "rejected")).toBe(true);
    expect(isTerminalState(PAYMENT_PROOF_STATUS_MACHINE, "approved")).toBe(true);
    expect(isTerminalState(PAYMENT_PROOF_STATUS_MACHINE, "rejected")).toBe(true);
    expect(canTransition(PAYMENT_PROOF_STATUS_MACHINE, "approved", "rejected")).toBe(false);
    expect(canTransition(PAYMENT_PROOF_STATUS_MACHINE, "rejected", "approved")).toBe(false);
  });

  it("normalizes dynamic DB user statuses and guards transitions", () => {
    expect(normalizeUserStatus("PENDING_VERIFICATION_123456_1799999999")).toBe("PENDING_VERIFICATION");
    expect(normalizeUserStatus("PENDING_2FA_987654_1799999999")).toBe("PENDING_2FA");
    expect(normalizeUserStatus("INVITED_TOKEN")).toBe("INVITED");
    expect(normalizeUserStatus("active")).toBe("ACTIVE");
    expect(normalizeUserStatus("UNKNOWN")).toBeNull();

    expect(canTransition(USER_STATUS_MACHINE, "PENDING_VERIFICATION_111111_123", "PENDING_PLAN_SELECTION")).toBe(true);
    expect(canTransition(USER_STATUS_MACHINE, "PENDING_2FA_222222_123", "ACTIVE")).toBe(true);
    expect(canTransition(USER_STATUS_MACHINE, "PENDING_APPROVAL", "ACTIVE")).toBe(true);
    expect(canTransition(USER_STATUS_MACHINE, "PENDING_APPROVAL", "REJECTED")).toBe(true);
    expect(canTransition(USER_STATUS_MACHINE, "REJECTED", "ACTIVE")).toBe(false);
    expect(isTerminalState(USER_STATUS_MACHINE, "REJECTED")).toBe(true);
  });
});

describe("JOURNAL_ENTRY_STATUS_MACHINE", () => {
  it("allows one-way DRAFT -> POSTED only", () => {
    expect(toJournalEntryState(false)).toBe("DRAFT");
    expect(toJournalEntryState(true)).toBe("POSTED");
    expect(canTransition(JOURNAL_ENTRY_STATUS_MACHINE, "DRAFT", "POSTED")).toBe(true);
    expect(canTransition(JOURNAL_ENTRY_STATUS_MACHINE, "POSTED", "DRAFT")).toBe(false);
    expect(isTerminalState(JOURNAL_ENTRY_STATUS_MACHINE, "POSTED")).toBe(true);
  });
});
