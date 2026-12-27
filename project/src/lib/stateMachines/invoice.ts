import { defineStateMachine } from "./core";

export const INVOICE_STATUSES = [
  "Unpaid",
  "Partial",
  "Paid",
  "Overdue",
  "Pending",
  "Pending Cost",
  "Cancelled",
] as const;

export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];

/** Invoice statuses included when FIFO-allocating excess customer/vendor payments. */
export const OUTSTANDING_INVOICE_STATUSES: readonly InvoiceStatus[] = [
  "Unpaid",
  "Partial",
  "Overdue",
  "Pending",
];

/** Invoice statuses excluded from AR/AP balance & auto-pay calculations. */
export const EXCLUDED_INVOICE_STATUSES: readonly InvoiceStatus[] = [
  "Cancelled",
  "Pending Cost",
];

/**
 * Invoice lifecycle transitions matching real accounting flows:
 * - "Pending Cost" moves to normal payable statuses once vendor CoS is confirmed.
 * - "Paid" can legitimately move back to "Partial"/"Unpaid"/"Overdue" when a
 *   linked payment is deleted/edited/reallocated or the invoice amount increases.
 * - "Cancelled" is terminal (excluded from AR/AP, auto-pay, and statements).
 */
export const INVOICE_STATUS_MACHINE = defineStateMachine<InvoiceStatus>({
  name: "InvoiceStatus",
  states: INVOICE_STATUSES,
  transitions: {
    "Pending Cost": ["Unpaid", "Partial", "Paid", "Overdue", "Pending", "Cancelled"],
    Pending: ["Unpaid", "Partial", "Paid", "Overdue", "Pending Cost", "Cancelled"],
    Unpaid: ["Partial", "Paid", "Overdue", "Pending", "Pending Cost", "Cancelled"],
    Overdue: ["Unpaid", "Partial", "Paid", "Pending Cost", "Cancelled"],
    Partial: ["Unpaid", "Paid", "Overdue", "Pending Cost", "Cancelled"],
    Paid: ["Partial", "Unpaid", "Overdue", "Cancelled"],
    Cancelled: [],
  },
});

export function isInvoiceOutstanding(status: string | null | undefined): boolean {
  return typeof status === "string" && (OUTSTANDING_INVOICE_STATUSES as readonly string[]).includes(status);
}

export function isInvoiceExcludedFromLedger(status: string | null | undefined): boolean {
  return typeof status === "string" && (EXCLUDED_INVOICE_STATUSES as readonly string[]).includes(status);
}
