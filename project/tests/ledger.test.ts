import { describe, expect, it, vi } from "vitest";
import { updateJournalEntriesForInvoice } from "@/lib/server/ledger";

function createMockPrisma(profile: "Customer" | "Vendor") {
  return {
    invoice: {
      findUnique: vi.fn().mockResolvedValue({
        profile,
        customerId: profile === "Customer" ? 2 : null,
        vendorId: profile === "Vendor" ? 3 : null,
      }),
    },
    journalEntry: {
      findFirst: vi.fn().mockResolvedValue({
        id: 10,
        lines: [
          { id: 1, debitAmount: 100, creditAmount: 0 },
          { id: 2, debitAmount: 0, creditAmount: 100 },
        ],
      }),
      update: vi.fn().mockResolvedValue({}),
    },
    journalEntryLine: {
      update: vi.fn().mockResolvedValue({}),
    },
    customerTransaction: {
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
    vendorTransaction: {
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
  };
}

describe("updateJournalEntriesForInvoice", () => {
  it("updates customer journal entry and propagates newDate for Customer invoices", async () => {
    const mockPrisma = createMockPrisma("Customer");
    const newDate = new Date("2026-08-15T00:00:00.000Z");

    const res = await updateJournalEntriesForInvoice(
      mockPrisma as any,
      1,
      100,
      150,
      2,
      2,
      null,
      null,
      "INV-001",
      "Updated invoice INV-001",
      1,
      newDate
    );

    expect(res).toEqual({ customerUpdated: true, vendorUpdated: false });
    expect(mockPrisma.journalEntry.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          totalDebit: 150,
          totalCredit: 150,
          date: newDate,
          postedAt: newDate,
        }),
      })
    );
    expect(mockPrisma.customerTransaction.updateMany).toHaveBeenCalledWith({
      where: { organizationId: 1, reference: "INV-001", type: "DEBIT" },
      data: { createdAt: newDate },
    });
    expect(mockPrisma.vendorTransaction.updateMany).not.toHaveBeenCalled();
  });

  it("updates vendor journal entry and propagates newDate for Vendor invoices", async () => {
    const mockPrisma = createMockPrisma("Vendor");
    const newDate = new Date("2026-08-15T00:00:00.000Z");

    const res = await updateJournalEntriesForInvoice(
      mockPrisma as any,
      2,
      100,
      150,
      null,
      null,
      3,
      3,
      "INV-003",
      "Updated vendor invoice INV-003",
      1,
      newDate
    );

    expect(res).toEqual({ customerUpdated: false, vendorUpdated: true });
    expect(mockPrisma.journalEntry.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          totalDebit: 150,
          totalCredit: 150,
          date: newDate,
          postedAt: newDate,
        }),
      })
    );
    expect(mockPrisma.vendorTransaction.updateMany).toHaveBeenCalledWith({
      where: { organizationId: 1, reference: "INV-003", type: "DEBIT" },
      data: { createdAt: newDate },
    });
    expect(mockPrisma.customerTransaction.updateMany).not.toHaveBeenCalled();
  });
});
