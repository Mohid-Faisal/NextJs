import { describe, expect, it } from "vitest";
import {
  calculateInvoicePaymentStatus,
  planFifoAllocations,
  planPartyFifoReallocation,
  processPaymentWithAllocation,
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

describe("planPartyFifoReallocation", () => {
  it("settles all older unpaid invoices when a lump-sum payment matches total owed on the newest invoice", () => {
    const invoices = [
      { id: 103, invoiceNumber: "600003", totalAmount: 3000, status: "Unpaid", effectiveDate: new Date("2025-03-01"), shipmentId: 3 },
      { id: 101, invoiceNumber: "600001", totalAmount: 1000, status: "Unpaid", effectiveDate: new Date("2025-01-01"), shipmentId: 1 },
      { id: 102, invoiceNumber: "600002", totalAmount: 2000, status: "Unpaid", effectiveDate: new Date("2025-02-01"), shipmentId: 2 },
    ];
    const payments = [{ id: 501, amount: 6000, date: new Date("2025-03-05") }];
    const res = planPartyFifoReallocation(invoices, payments);
    expect(res.allocations).toEqual([
      { paymentId: 501, invoiceId: 101, amount: 1000 },
      { paymentId: 501, invoiceId: 102, amount: 2000 },
      { paymentId: 501, invoiceId: 103, amount: 3000 },
    ]);
    expect(res.invoiceUpdates.every((u) => u.newStatus === "Paid")).toBe(true);
    expect(res.summary.paidCount).toBe(3);
    expect(res.summary.partialCount).toBe(0);
    expect(res.summary.unpaidCount).toBe(0);
    expect(res.summary.statusChangedCount).toBe(3);
    expect(res.summary.unallocatedCredit).toBe(0);
  });

  it("allocates a partial lump sum oldest-first and marks the boundary invoice Partial", () => {
    const invoices = [
      { id: 1, invoiceNumber: "INV-1", totalAmount: 1000, status: "Unpaid", effectiveDate: new Date("2025-01-01") },
      { id: 2, invoiceNumber: "INV-2", totalAmount: 1000, status: "Unpaid", effectiveDate: new Date("2025-02-01") },
      { id: 3, invoiceNumber: "INV-3", totalAmount: 1000, status: "Unpaid", effectiveDate: new Date("2025-03-01") },
    ];
    const payments = [{ id: 10, amount: 1600, date: new Date("2025-03-10") }];
    const res = planPartyFifoReallocation(invoices, payments);
    expect(res.invoiceUpdates.map((u) => ({ id: u.id, status: u.newStatus, paid: u.paidAmount, rem: u.remainingAmount }))).toEqual([
      { id: 1, status: "Paid", paid: 1000, rem: 0 },
      { id: 2, status: "Partial", paid: 600, rem: 400 },
      { id: 3, status: "Unpaid", paid: 0, rem: 1000 },
    ]);
    expect(res.summary.paidCount).toBe(1);
    expect(res.summary.partialCount).toBe(1);
    expect(res.summary.unpaidCount).toBe(1);
  });

  it("reports advance overpayment as unallocatedCredit", () => {
    const invoices = [
      { id: 1, invoiceNumber: "INV-1", totalAmount: 500, status: "Unpaid", effectiveDate: new Date("2025-01-01") },
    ];
    const payments = [{ id: 10, amount: 1200, date: new Date("2025-01-05") }];
    const res = planPartyFifoReallocation(invoices, payments);
    expect(res.summary.paidCount).toBe(1);
    expect(res.summary.unallocatedCredit).toBe(700);
    expect(res.allocations).toEqual([{ paymentId: 10, invoiceId: 1, amount: 500 }]);
  });

  it("preserves Overdue when unpaid and upgrades when covered", () => {
    const invoices = [
      { id: 1, invoiceNumber: "INV-1", totalAmount: 1000, status: "Overdue", effectiveDate: new Date("2025-01-01") },
      { id: 2, invoiceNumber: "INV-2", totalAmount: 1000, status: "Overdue", effectiveDate: new Date("2025-02-01") },
    ];
    const payments = [{ id: 10, amount: 1000, date: new Date("2025-02-10") }];
    const res = planPartyFifoReallocation(invoices, payments);
    expect(res.invoiceUpdates[0].newStatus).toBe("Paid");
    expect(res.invoiceUpdates[1].newStatus).toBe("Overdue");
    expect(res.summary.statusChangedCount).toBe(1);
  });
});

describe("processPaymentWithAllocation", () => {
  it("creates Payment before persisting allocations and links them to the newly created payment.id even if reference is reused", async () => {
    const callOrder: string[] = [];
    const createdAllocations: Array<{ paymentId: number; invoiceId: number; amount: number }> = [];
    const invoices = new Map<string, any>([
      ["INV-1", { id: 1, invoiceNumber: "INV-1", totalAmount: 500, customerId: 7, vendorId: null, customer: { CompanyName: "Acme" }, vendor: null }],
      ["INV-2", { id: 2, invoiceNumber: "INV-2", totalAmount: 1000, customerId: 7, vendorId: null, customer: { CompanyName: "Acme" }, vendor: null }],
    ]);

    const tx = {
      invoice: {
        findUnique: async ({ where }: any) => invoices.get(where.organizationId_invoiceNumber.invoiceNumber) ?? null,
        findMany: async () => [
          { id: 1, invoiceNumber: "INV-1", totalAmount: 500, invoiceDate: new Date("2025-01-01"), shipment: { shipmentDate: new Date("2025-01-01") } },
        ],
        update: async () => ({}),
      },
      paymentAllocation: {
        aggregate: async () => ({ _sum: { amount: 0 } }),
        groupBy: async () => [],
        createMany: async ({ data }: any) => {
          callOrder.push("allocation.createMany");
          createdAllocations.push(...data);
          return { count: data.length };
        },
      },
      payment: {
        findFirst: async () => ({ id: 999 }), // Simulate reused reference belonging to an older payment
        findMany: async () => [],
        create: async ({ data }: any) => {
          callOrder.push("payment.create");
          return { id: 42, ...data };
        },
      },
      customers: {
        findFirst: async () => ({ id: 7, currentBalance: 0 }),
        update: async () => ({}),
      },
      customerTransaction: {
        create: async () => {
          callOrder.push("customerTransaction.create");
          return { id: 1 };
        },
      },
    };

    const mockPrisma = {
      $transaction: async (fn: any) => fn(tx),
    };

    const result = await processPaymentWithAllocation(
      mockPrisma,
      "INV-2",
      1500,
      "CUSTOMER_PAYMENT",
      "CASH",
      "SHARED-REF",
      "Lump sum payment",
      "2025-02-01",
      undefined,
      undefined,
      1
    );

    expect(result.payment.id).toBe(42);
    expect(callOrder.indexOf("payment.create")).toBeGreaterThanOrEqual(0);
    expect(callOrder.indexOf("allocation.createMany")).toBeGreaterThan(callOrder.indexOf("payment.create"));
    expect(createdAllocations).toEqual([
      { organizationId: 1, paymentId: 42, invoiceId: 2, amount: 1000 },
      { organizationId: 1, paymentId: 42, invoiceId: 1, amount: 500 },
    ]);
  });
});
