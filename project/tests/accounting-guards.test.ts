import { describe, expect, it } from "vitest";
import {
  findLikelyDuplicatePayments,
  isDateLocked,
  referencesOverlap,
} from "@/lib/accounts/accountingGuards";
import { reconcileVendorStatement } from "@/lib/accounts/statementReconciler";
import { resolveShipmentVendorCost } from "@/lib/shipments/shipmentService";

describe("accountingGuards", () => {
  it("evaluates period lock date inclusively on YYYY-MM-DD", () => {
    expect(isDateLocked("2025-12-31", "2025-12-31")).toBe(true);
    expect(isDateLocked("2025-11-01T12:00:00Z", "2025-12-31")).toBe(true);
    expect(isDateLocked("2026-01-01", "2025-12-31")).toBe(false);
    expect(isDateLocked("2020-01-01", null)).toBe(false);
  });

  it("detects overlapping payment references (e.g. 061388 vs 13061388) while ignoring generic placeholders", () => {
    expect(referencesOverlap("061388", "13061388")).toBe(true);
    expect(referencesOverlap("BRV-035310", "brv035310")).toBe(true);
    expect(referencesOverlap("104683", "104683")).toBe(true);
    expect(referencesOverlap("0000", "0000")).toBe(false);
    expect(referencesOverlap("Online", "Online")).toBe(false);
    expect(referencesOverlap("123456", "654321")).toBe(false);
  });

  it("flags likely duplicate payments by amount+date or overlapping reference", async () => {
    const mockPrisma = {
      payment: {
        findMany: async () => [
          {
            id: 3555,
            date: new Date("2026-05-11T00:00:00Z"),
            amount: 32280,
            reference: "13061388",
            invoice: "618502",
          },
          {
            id: 4000,
            date: new Date("2026-06-01T00:00:00Z"),
            amount: 50000,
            reference: "BRV-099111",
            invoice: "618600",
          },
        ],
      },
    };

    const hits = await findLikelyDuplicatePayments(mockPrisma, {
      organizationId: 1,
      transactionType: "EXPENSE",
      partyId: 3,
      amount: 32280,
      date: new Date("2026-12-11T00:00:00Z"),
      reference: "061388",
    });
    expect(hits).toHaveLength(1);
    expect(hits[0].reason).toBe("overlapping_reference");
    expect(hits[0].id).toBe(3555);

    const sameAmtHits = await findLikelyDuplicatePayments(mockPrisma, {
      organizationId: 1,
      transactionType: "EXPENSE",
      partyId: 3,
      amount: 50000,
      date: new Date("2026-06-02T00:00:00Z"),
      reference: "BRV-099999",
    });
    expect(sameAmtHits).toHaveLength(1);
    expect(sameAmtHits[0].reason).toBe("same_amount_and_date");
    expect(sameAmtHits[0].id).toBe(4000);
  });
});

describe("resolveShipmentVendorCost (Option A cosPending)", () => {
  it("strictly returns 0 when cosPending is true without falling back to rate lookup or customer price", async () => {
    const cost = await resolveShipmentVendorCost(
      {},
      {
        organizationId: 1,
        manualRate: true,
        cosPending: true,
        cos: 5000,
        vendorPrice: 4000,
        vendor: "Movers Group",
        destination: "US",
        weight: 10,
        originalPrice: 12000,
        fixedCharge: 1000,
      }
    );
    expect(cost).toBe(0);
  });
});

describe("reconcileVendorStatement", () => {
  it("matches tracking IDs, flags amount mismatches, missing bills, and unmatched payments", () => {
    const result = reconcileVendorStatement(
      [
        { date: "2026-12-01", trackingId: "TRK-1", debit: 10000 },
        { date: "2026-12-02", trackingId: "TRK-2", debit: 15000 },
        { date: "2026-12-03", trackingId: "TRK-MISSING", debit: 8000 },
        { date: "2026-12-05", reference: "061388", credit: 10000 },
      ],
      [
        { id: 1, invoiceNumber: "619001", trackingNumber: "TRK-1", totalAmount: 10000, invoiceDate: "2026-12-01T00:00:00Z", status: "Paid" },
        { id: 2, invoiceNumber: "619002", trackingNumber: "TRK-2", totalAmount: 12000, invoiceDate: "2026-12-02T00:00:00Z", status: "Unpaid" },
      ],
      [
        { id: 10, date: "2026-12-05T00:00:00Z", amount: 10000, reference: "13061388", invoice: "619001" },
      ]
    );
    expect(result.summary.matchedCount).toBe(1);
    expect(result.summary.amountMismatchCount).toBe(1);
    expect(result.amountMismatches[0].diff).toBe(3000);
    expect(result.summary.missingInAppCount).toBe(1);
    expect(result.paymentComparison.matchedPayments).toBe(1);
    expect(result.paymentComparison.unmatchedStatementPayments).toHaveLength(0);
  });
});
