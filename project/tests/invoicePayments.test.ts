import { describe, expect, it } from "vitest";
import {
  calculateInvoicePaymentStatus,
  planFifoAllocations,
} from "@/lib/accounts/invoicePayments";

describe("planFifoAllocations", () => {
  it("keeps one payment's cash split across invoices FIFO without inventing extra payments", () => {
    const invoices = [
      { id: 1, invoiceNumber: "600001", totalAmount: 1000 },
      { id: 2, invoiceNumber: "600002", totalAmount: 1000 },
      { id: 3, invoiceNumber: "600003", totalAmount: 1000 },
    ];
    const paid = new Map<number, number>([
      [1, 0],
      [2, 200],
      [3, 0],
    ]);
    const planned = planFifoAllocations(invoices, paid, 2500);
    expect(planned).toEqual([
      { invoiceId: 1, invoiceNumber: "600001", amount: 1000 },
      { invoiceId: 2, invoiceNumber: "600002", amount: 800 },
      { invoiceId: 3, invoiceNumber: "600003", amount: 700 },
    ]);
    expect(planned.reduce((s, p) => s + p.amount, 0)).toBe(2500);
  });

  it("stops when excess is exhausted", () => {
    const invoices = [
      { id: 1, invoiceNumber: "A", totalAmount: 100 },
      { id: 2, invoiceNumber: "B", totalAmount: 100 },
    ];
    const planned = planFifoAllocations(invoices, new Map(), 40);
    expect(planned).toEqual([{ invoiceId: 1, invoiceNumber: "A", amount: 40 }]);
  });

  it("avoids floating-point drift across decimal invoice amounts", () => {
    const invoices = [
      { id: 1, invoiceNumber: "619158", totalAmount: 15624.33 },
      { id: 2, invoiceNumber: "619166", totalAmount: 11580.67 },
    ];
    const planned = planFifoAllocations(invoices, new Map(), 27205);
    expect(planned).toEqual([
      { invoiceId: 1, invoiceNumber: "619158", amount: 15624.33 },
      { invoiceId: 2, invoiceNumber: "619166", amount: 11580.67 },
    ]);
  });
});

describe("calculateInvoicePaymentStatus", () => {
  it("preserves unallocated remainder of a legacy payment when excess was allocated elsewhere", async () => {
    const mockPrisma = {
      paymentAllocation: {
        aggregate: async () => ({ _sum: { amount: 0 } }),
      },
      payment: {
        findMany: async () => [
          {
            amount: 1000,
            allocations: [{ invoiceId: 2, amount: 300 }],
          },
        ],
      },
    };
    const res = await calculateInvoicePaymentStatus(mockPrisma, "INV-1", 700, 1, 1);
    expect(res).toEqual({
      status: "Paid",
      totalPaid: 700,
      remainingAmount: 0,
      totalAmount: 700,
    });
  });

  it("does not double-count a payment whose full amount is allocated to other invoices", async () => {
    const mockPrisma = {
      paymentAllocation: {
        aggregate: async () => ({ _sum: { amount: 0 } }),
      },
      payment: {
        findMany: async () => [
          {
            amount: 66732,
            allocations: [
              { invoiceId: 10, amount: 15624 },
              { invoiceId: 11, amount: 51108 },
            ],
          },
        ],
      },
    };
    const res = await calculateInvoicePaymentStatus(mockPrisma, "619192", 5000, 1, 9);
    expect(res).toEqual({
      status: "Unpaid",
      totalPaid: 0,
      remainingAmount: 5000,
      totalAmount: 5000,
    });
  });
});
