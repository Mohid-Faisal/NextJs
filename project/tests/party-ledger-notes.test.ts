import { describe, expect, it } from "vitest";
import {
  compareDisplayOrder,
  compareVoucherChronological,
  computePartyNetAsOf,
  computePartyVoucherDate,
  computeRunningBalances,
  debitVoucherDateFromInvoice,
  isStartingBalanceRef,
  resolveCreditPaymentVoucherDate,
  signedLedgerDelta,
  type LedgerTxnWithVoucher,
  type PaymentRowForVoucherDate,
} from "@/lib/accounts/partyLedger";
import { computeNoteBalanceDelta } from "@/lib/accounts/notesService";

describe("partyLedger sign conventions & running balances", () => {
  it("enforces customer receivable sign (DEBIT decreases, CREDIT increases) with STARTING-BALANCE anchor", () => {
    expect(signedLedgerDelta("customer", "DEBIT", 500)).toBe(-500);
    expect(signedLedgerDelta("customer", "CREDIT", 300)).toBe(300);
    expect(isStartingBalanceRef("STARTING-BALANCE-CUST-1")).toBe(true);
    expect(isStartingBalanceRef("INV-001")).toBe(false);

    const txns = [
      {
        id: 1,
        type: "DEBIT",
        amount: 1000,
        reference: "STARTING-BALANCE-CUST-1",
        invoice: null,
        createdAt: new Date("2025-01-01T00:00:00Z"),
      },
      {
        id: 2,
        type: "DEBIT",
        amount: 400,
        reference: "600001",
        invoice: "600001",
        createdAt: new Date("2025-01-05T00:00:00Z"),
      },
      {
        id: 3,
        type: "CREDIT",
        amount: 750,
        reference: "PAY-1",
        invoice: "600001",
        createdAt: new Date("2025-01-10T00:00:00Z"),
      },
    ];

    const { balanceByTxId, finalBalance } = computeRunningBalances("customer", txns);
    // Starting balance DEBIT 1000 => -1000 (customer owes 1000), not double-applied
    expect(balanceByTxId.get(1)).toEqual({ previousBalance: 0, newBalance: -1000 });
    expect(balanceByTxId.get(2)).toEqual({ previousBalance: -1000, newBalance: -1400 });
    expect(balanceByTxId.get(3)).toEqual({ previousBalance: -1400, newBalance: -650 });
    expect(finalBalance).toBe(-650);
  });

  it("enforces vendor payable sign (DEBIT increases, CREDIT decreases) with STARTING-BALANCE anchor", () => {
    expect(signedLedgerDelta("vendor", "DEBIT", 500)).toBe(500);
    expect(signedLedgerDelta("vendor", "CREDIT", 300)).toBe(-300);

    const txns = [
      {
        id: 10,
        type: "DEBIT",
        amount: 2000,
        reference: "STARTING-BALANCE-VEND-5",
        invoice: null,
        createdAt: new Date("2025-01-01T00:00:00Z"),
      },
      {
        id: 11,
        type: "DEBIT",
        amount: 500,
        reference: "600003",
        invoice: "600003",
        createdAt: new Date("2025-01-05T00:00:00Z"),
      },
      {
        id: 12,
        type: "CREDIT",
        amount: 1200,
        reference: "VPAY-1",
        invoice: "600003",
        createdAt: new Date("2025-01-08T00:00:00Z"),
      },
    ];

    const { balanceByTxId, finalBalance } = computeRunningBalances("vendor", txns);
    expect(balanceByTxId.get(10)).toEqual({ previousBalance: 0, newBalance: 2000 });
    expect(balanceByTxId.get(11)).toEqual({ previousBalance: 2000, newBalance: 2500 });
    expect(balanceByTxId.get(12)).toEqual({ previousBalance: 2500, newBalance: 1300 });
    expect(finalBalance).toBe(1300);
  });

  it("computes net balance as-of endExclusive date using voucher dates", () => {
    const d1 = new Date("2026-01-05T00:00:00Z");
    const d2 = new Date("2026-02-10T00:00:00Z");
    const cutoff = new Date("2026-02-01T00:00:00Z");

    const rows: LedgerTxnWithVoucher[] = [
      {
        type: "DEBIT",
        amount: 300,
        reference: "STARTING-BALANCE",
        invoice: null,
        createdAt: new Date("1970-01-01T00:00:00Z"),
        voucherDate: new Date("1970-01-01T00:00:00Z"),
      },
      { type: "DEBIT", amount: 500, reference: "600001", invoice: "600001", createdAt: d1, voucherDate: d1 },
      { type: "CREDIT", amount: 200, reference: "PAY-2", invoice: "600001", createdAt: d2, voucherDate: d2 },
    ];

    // Before Feb 1: only starting (-300) + Jan debit (-500) = -800 for customer
    expect(computePartyNetAsOf("customer", rows, cutoff)).toBe(-800);
    // Vendor sign: starting (+300) + Jan debit (+500) = +800
    expect(computePartyNetAsOf("vendor", rows, cutoff)).toBe(800);
  });
});

describe("partyLedger voucher-date resolution & chronological tie-breakers", () => {
  it("resolves DEBIT voucher date preferring shipmentDate over invoiceDate", () => {
    const shipDate = new Date("2026-03-01T00:00:00Z");
    const invDate = new Date("2026-03-05T00:00:00Z");
    expect(debitVoucherDateFromInvoice({ shipmentDate: shipDate, invoiceDate: invDate })).toBe(
      shipDate
    );
    expect(debitVoucherDateFromInvoice({ invoiceDate: invDate })).toBe(invDate);
    expect(debitVoucherDateFromInvoice(undefined)).toBeUndefined();
  });

  it("disambiguates placeholder references (e.g. '00000') using invoice+amount", () => {
    const p1Date = new Date("2026-02-01T00:00:00Z");
    const p2Date = new Date("2026-02-20T00:00:00Z");
    const payments: PaymentRowForVoucherDate[] = [
      { id: 1, date: p1Date, amount: 500, invoice: "600010", reference: "00000" },
      { id: 2, date: p2Date, amount: 900, invoice: "600011", reference: "00000" },
    ];

    expect(
      resolveCreditPaymentVoucherDate(
        { amount: 900, invoice: "600011", reference: "00000", createdAt: new Date("2026-02-21Z") },
        payments
      )
    ).toBe(p2Date);
  });

  it("keeps note date precedence over invoice/payment lookup", () => {
    const noteDate = new Date("2026-04-10T00:00:00Z");
    const createdAt = new Date("2026-04-12T00:00:00Z");
    const resolved = computePartyVoucherDate(
      {
        type: "CREDIT",
        amount: 250,
        invoice: "600010",
        reference: "#CR-0001",
        createdAt,
      },
      {
        notesDateMap: new Map([["#CR-0001", noteDate]]),
        invoicesMap: new Map([["600010", { invoiceDate: new Date("2026-04-01Z") }]]),
        paymentsForVoucher: [
          { id: 1, date: new Date("2026-04-02Z"), amount: 250, invoice: "600010", reference: "#CR-0001" },
        ],
      }
    );
    expect(resolved).toBe(noteDate);
  });

  it("applies exact same-date tie-breakers (Customer DEBIT<CREDIT, Vendor CREDIT<DEBIT, display order)", () => {
    const sameDay = new Date("2026-05-01T00:00:00Z");
    const debitRow: LedgerTxnWithVoucher = {
      type: "DEBIT",
      amount: 100,
      reference: "600001",
      invoice: "600001",
      createdAt: sameDay,
      voucherDate: sameDay,
    };
    const creditRow: LedgerTxnWithVoucher = {
      type: "CREDIT",
      amount: 100,
      reference: "PAY-1",
      invoice: "600001",
      createdAt: sameDay,
      voucherDate: sameDay,
    };

    expect(compareVoucherChronological("customer", debitRow, creditRow)).toBeLessThan(0);
    expect(compareVoucherChronological("vendor", debitRow, creditRow)).toBeGreaterThan(0);
    // Display desc puts CREDIT on top of DEBIT for same day + timestamp
    expect(compareDisplayOrder(debitRow, creditRow, "desc")).toBeGreaterThan(0);
    expect(compareDisplayOrder(debitRow, creditRow, "asc")).toBeLessThan(0);
  });
});

describe("notesService balance math", () => {
  it("computes exact signed deltas for customer credit notes and vendor debit notes", () => {
    // Customer domain ("credit"): CREDIT increases balance, DEBIT decreases balance
    expect(computeNoteBalanceDelta("credit", "CREDIT", 150)).toBe(150);
    expect(computeNoteBalanceDelta("credit", "DEBIT", 150)).toBe(-150);

    // Vendor domain ("debit"): DEBIT increases payable balance, CREDIT decreases payable balance
    expect(computeNoteBalanceDelta("debit", "DEBIT", 220)).toBe(220);
    expect(computeNoteBalanceDelta("debit", "CREDIT", 220)).toBe(-220);
  });
});
