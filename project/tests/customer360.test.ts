import { describe, expect, it } from "vitest";
import {
  buildAgingBuckets,
  buildCustomer360Analytics,
  classifyDeliveryBucket,
  evaluateDocumentHealth,
  pctDelta,
  resolvePeriodBounds,
} from "../src/lib/customers/customer360";

describe("resolvePeriodBounds", () => {
  const fixedNow = new Date("2026-12-15T12:00:00Z");

  it("handles all-time period with null from bound", () => {
    const p = resolvePeriodBounds("all", null, null, fixedNow);
    expect(p.key).toBe("all");
    expect(p.from).toBeNull();
    expect(p.previousFrom).toBeNull();
  });

  it("computes previous window for 30d period", () => {
    const p = resolvePeriodBounds("30d", null, null, fixedNow);
    expect(p.key).toBe("30d");
    expect(p.from).not.toBeNull();
    expect(p.previousFrom).not.toBeNull();
    expect(p.previousTo!.getTime()).toBeLessThan(p.from!.getTime());
  });

  it("defaults unknown period keys to 12m", () => {
    const p = resolvePeriodBounds("invalid", null, null, fixedNow);
    expect(p.key).toBe("12m");
  });
});

describe("pctDelta", () => {
  it("computes positive and negative deltas accurately", () => {
    expect(pctDelta(150, 100)).toBe(50);
    expect(pctDelta(50, 100)).toBe(-50);
    expect(pctDelta(100, 0)).toBe(100);
    expect(pctDelta(0, 0)).toBeNull();
  });
});

describe("evaluateDocumentHealth", () => {
  const now = new Date("2026-12-15T00:00:00Z");

  it("flags missing documents", () => {
    expect(evaluateDocumentHealth("", "", null, now).status).toBe("missing");
  });

  it("flags expired documents", () => {
    expect(evaluateDocumentHealth("CNIC", "12345", "2026-12-01", now).status).toBe("expired");
  });

  it("flags documents expiring within 30 days", () => {
    expect(evaluateDocumentHealth("Passport", "AB123", "2026-12-25", now).status).toBe("expiring_soon");
  });

  it("marks valid documents beyond 30 days", () => {
    expect(evaluateDocumentHealth("NTN", "999", "2028-01-01", now).status).toBe("valid");
  });
});

describe("classifyDeliveryBucket", () => {
  it("classifies shipment statuses properly", () => {
    expect(classifyDeliveryBucket("Delivered")).toBe("delivered");
    expect(classifyDeliveryBucket("Out for Delivery")).toBe("in_transit");
    expect(classifyDeliveryBucket("In Transit")).toBe("in_transit");
    expect(classifyDeliveryBucket("On Hold")).toBe("exception");
    expect(classifyDeliveryBucket("LOST")).toBe("exception");
    expect(classifyDeliveryBucket("Pending")).toBe("pending");
  });
});

describe("buildAgingBuckets", () => {
  const now = new Date("2026-12-15T00:00:00Z");

  it("buckets open invoices by age and excludes paid/cancelled", () => {
    const res = buildAgingBuckets(
      [
        { id: 1, invoiceNumber: "600001", invoiceDate: "2026-12-05", totalAmount: 1000, paidAmount: 0, dueAmount: 1000, status: "Unpaid" },
        { id: 2, invoiceNumber: "600002", invoiceDate: "2026-10-30", totalAmount: 2000, paidAmount: 500, dueAmount: 1500, status: "Partial" },
        { id: 3, invoiceNumber: "600003", invoiceDate: "2026-08-01", totalAmount: 500, paidAmount: 0, dueAmount: 500, status: "Overdue" },
        { id: 4, invoiceNumber: "600004", invoiceDate: "2026-09-01", totalAmount: 700, paidAmount: 700, dueAmount: 0, status: "Paid" },
        { id: 5, invoiceNumber: "600005", invoiceDate: "2026-09-01", totalAmount: 800, paidAmount: 0, dueAmount: 800, status: "Cancelled" },
      ],
      now
    );

    expect(res.totalOpen).toBe(3000);
    expect(res.overdueCount).toBe(2);
    expect(res.buckets.find((b) => b.key === "0-30")?.amount).toBe(1000);
    expect(res.buckets.find((b) => b.key === "31-60")?.amount).toBe(1500);
    expect(res.buckets.find((b) => b.key === "90+")?.amount).toBe(500);
  });
});

describe("buildCustomer360Analytics", () => {
  const now = new Date("2026-12-15T12:00:00Z");

  it("uses repo balance sign convention (negative = receivable due) and computes profit, rank, and insights", () => {
    const period = resolvePeriodBounds("12m", null, null, now);
    const result = buildCustomer360Analytics({
      customer: {
        id: 7,
        CompanyName: "Acme Exports",
        PersonName: "Ali Khan",
        Email: "ali@acme.com",
        Phone: "+923001234567",
        DocumentType: "NTN",
        DocumentNumber: "1234567-8",
        DocumentExpiry: "2027-12-31",
        Country: "PK",
        State: "PB",
        City: "Lahore",
        Zip: "54000",
        Address: "12 Main Blvd",
        ActiveStatus: "Active",
        currentBalance: -15000, // customer owes us 15,000
        creditLimit: 20000,
        createdAt: "2025-01-10T00:00:00Z",
      },
      currency: "PKR",
      period,
      sentShipments: [
        {
          id: 101,
          trackingId: "TRK-101",
          invoiceNumber: "600010",
          referenceNumber: "REF-1",
          senderName: "Acme Exports",
          recipientName: "London Imports",
          destination: "GB",
          deliveryStatus: "Delivered",
          trackingStatus: "Delivered",
          invoiceStatus: "Paid",
          shippingMode: "Air",
          packaging: "Wpx",
          vendor: "DHL",
          serviceMode: "Express",
          weight: 10,
          totalWeight: 10,
          totalPackages: 1,
          amount: 1,
          totalCost: 25000,
          cos: 18000,
          shipmentDate: "2026-11-20T00:00:00Z",
          createdAt: "2026-11-20T00:00:00Z",
        },
        {
          id: 102,
          trackingId: "TRK-102",
          invoiceNumber: "600014",
          referenceNumber: "REF-2",
          senderName: "Acme Exports",
          recipientName: "London Imports",
          destination: "GB",
          deliveryStatus: "In Transit",
          trackingStatus: "In Transit",
          invoiceStatus: "Unpaid",
          shippingMode: "Air",
          packaging: "Wpx",
          vendor: "DHL",
          serviceMode: "Express",
          weight: 5,
          totalWeight: 5,
          totalPackages: 1,
          amount: 1,
          totalCost: 15000,
          cos: 10000,
          shipmentDate: "2026-12-05T00:00:00Z",
          createdAt: "2026-12-05T00:00:00Z",
        },
      ],
      receivedShipments: [],
      customerInvoices: [
        {
          id: 1,
          invoiceNumber: "600010",
          invoiceDate: "2026-11-20T00:00:00Z",
          trackingNumber: "TRK-101",
          destination: "GB",
          weight: 10,
          profile: "Customer",
          status: "Paid",
          totalAmount: 25000,
          currency: "PKR",
          shipmentId: 101,
          createdAt: "2026-11-20T00:00:00Z",
          allocations: [{ amount: 25000, paymentId: 1 }],
        },
        {
          id: 2,
          invoiceNumber: "600014",
          invoiceDate: "2026-12-05T00:00:00Z",
          trackingNumber: "TRK-102",
          destination: "GB",
          weight: 5,
          profile: "Customer",
          status: "Unpaid",
          totalAmount: 15000,
          currency: "PKR",
          shipmentId: 102,
          createdAt: "2026-12-05T00:00:00Z",
          allocations: [],
        },
      ],
      vendorCostByShipmentId: new Map([
        [101, 18000],
        [102, 10000],
      ]),
      vendorCostByCustomerInvoiceNumber: new Map(),
      payments: [
        {
          id: 1,
          transactionType: "INCOME",
          category: "Customer Payment",
          date: "2026-11-25T00:00:00Z",
          amount: 25000,
          mode: "BANK_TRANSFER",
          reference: "PAY-1",
          invoice: "600010",
          description: "Settled invoice 600010",
          allocations: [{ invoiceId: 1, amount: 25000 }],
        },
      ],
      creditNotes: [],
      transactions: [],
      orgRank: 2,
      orgCustomerCount: 25,
      orgTotalRevenue: 200000,
      now,
    });

    expect(result.kpis.outstandingReceivable).toBe(15000);
    expect(result.kpis.creditBalance).toBe(0);
    expect(result.kpis.creditUtilizationPct).toBe(75);
    expect(result.kpis.revenue).toBe(40000);
    expect(result.kpis.cost).toBe(28000);
    expect(result.kpis.grossProfit).toBe(12000);
    expect(result.kpis.grossMarginPct).toBe(30);
    expect(result.kpis.deliveryRatePct).toBe(50);
    expect(result.kpis.avgDaysToPay).toBe(5);
    expect(result.kpis.orgRank).toBe(2);
    expect(result.kpis.revenueSharePct).toBe(20);
    expect(result.health.segment).toBe("VIP");
    expect(result.recipients[0].name).toBe("London Imports");
    expect(result.breakdowns.destinations[0].label).toBe("United Kingdom");
    expect(result.insights.length).toBeGreaterThan(0);
  });

  it("handles brand-new customer with zero shipments gracefully", () => {
    const period = resolvePeriodBounds("12m", null, null, now);
    const result = buildCustomer360Analytics({
      customer: {
        id: 99,
        CompanyName: "Fresh Co",
        PersonName: "",
        Email: "",
        Phone: "",
        DocumentType: "",
        DocumentNumber: "",
        DocumentExpiry: null,
        Country: "US",
        State: "",
        City: "",
        Zip: "",
        Address: "",
        ActiveStatus: "Active",
        currentBalance: 0,
        creditLimit: 0,
        createdAt: "2026-12-10T00:00:00Z",
      },
      currency: "USD",
      period,
      sentShipments: [],
      receivedShipments: [],
      customerInvoices: [],
      vendorCostByShipmentId: new Map(),
      vendorCostByCustomerInvoiceNumber: new Map(),
      payments: [],
      creditNotes: [],
      transactions: [],
      orgRank: null,
      orgCustomerCount: 10,
      orgTotalRevenue: 50000,
      now,
    });

    expect(result.health.tier).toBe("New");
    expect(result.health.segment).toBe("New");
    expect(result.kpis.revenue).toBe(0);
    expect(result.customer.documentHealth.status).toBe("missing");
  });
});
