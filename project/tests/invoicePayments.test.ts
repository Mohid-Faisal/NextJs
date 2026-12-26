import { describe, expect, it } from "vitest";
import {
  calculateInvoicePaymentStatus,
  planFifoAllocations,
} from "@/lib/accounts/invoicePayments";
import {
  parseLegacyAllocations,
  vendorExpensePaidTotalsByInvoice,
} from "@/lib/accounts/skynetVendorAutoPay";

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

describe("parseLegacyAllocations", () => {
  it("extracts invoice allocations from legacy description suffixes", () => {
    expect(
      parseLegacyAllocations(
        "IB-Funds Transfer | ALLOCATIONS:600647:13160.00|600712:6316.00|bad:0|empty:"
      )
    ).toEqual([
      { invoiceNumber: "600647", amount: 13160 },
      { invoiceNumber: "600712", amount: 6316 },
    ]);
    expect(parseLegacyAllocations("Cash Paid")).toEqual([]);
    expect(parseLegacyAllocations(null)).toEqual([]);
  });
});

describe("vendorExpensePaidTotalsByInvoice", () => {
  it("accounts for PaymentAllocation rows and legacy ALLOCATIONS descriptions without double-counting", async () => {
    const invoices = [
      { id: 1, invoiceNumber: "617932" },
      { id: 2, invoiceNumber: "617937" },
      { id: 3, invoiceNumber: "600647" },
      { id: 4, invoiceNumber: "600712" },
      { id: 5, invoiceNumber: "601207" },
      { id: 6, invoiceNumber: "607327" },
    ];
    const mockPrisma = {
      paymentAllocation: {
        groupBy: async () => [{ invoiceId: 6, _sum: { amount: 25306 } }],
      },
      payment: {
        findMany: async () => [
          // Allocated via PaymentAllocation table (must not double count)
          {
            amount: 25306,
            invoice: "607327",
            description: "Cash Paid",
            allocations: [{ invoiceId: 6, amount: 25306 }],
          },
          // Legacy payment with excess allocated via description string
          {
            amount: 10183,
            invoice: "601207",
            description: "Cash Paid | ALLOCATIONS:600647:6563.00",
            allocations: [],
          },
          // Multi-invoice legacy allocation
          {
            amount: 20000,
            invoice: "617932",
            description: "IBFT | ALLOCATIONS:617937:7630.00|600712:6316.00",
            allocations: [],
          },
          // Plain unallocated direct payment
          {
            amount: 5000,
            invoice: "600647",
            description: "IBFT",
            allocations: [],
          },
        ],
      },
    } as any;

    const totals = await vendorExpensePaidTotalsByInvoice(mockPrisma, 1, 3, invoices);
    expect(totals.get("607327")).toBe(25306);
    expect(totals.get("601207")).toBe(3620);
    expect(totals.get("600647")).toBe(11563);
    expect(totals.get("617932")).toBe(6054);
    expect(totals.get("617937")).toBe(7630);
    expect(totals.get("600712")).toBe(6316);
  });
});
