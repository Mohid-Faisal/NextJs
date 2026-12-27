import { describe, expect, it } from "vitest";
import {
  computeBalanceSheet,
  computeBalanceSheetFromAggregates,
  type AccountBookEntry,
  type BalanceSheetAggregateRow,
  type ChartOfAccount,
} from "@/components/dashboard/reports/glAccountMath";

const sampleAccounts: ChartOfAccount[] = [
  { id: 1, code: "1001", accountName: "Cash", category: "Asset", type: "Current Asset" },
  { id: 2, code: "1201", accountName: "Accounts Receivable", category: "Asset", type: "Current Asset" },
  { id: 3, code: "1501", accountName: "Office Equipment", category: "Asset", type: "Fixed Asset" },
  { id: 4, code: "2001", accountName: "Accounts Payable", category: "Liability", type: "Current Liability" },
  { id: 5, code: "2501", accountName: "Bank Loan", category: "Liability", type: "Non-Current Liability" },
  { id: 6, code: "3001", accountName: "Owner Capital", category: "Equity", type: "Equity" },
  { id: 7, code: "3102", accountName: "Retained Earnings", category: "Equity", type: "Equity" },
  { id: 8, code: "3103", accountName: "Current Year Earnings", category: "Equity", type: "Equity" },
  { id: 9, code: "4001", accountName: "Shipping Revenue", category: "Revenue", type: "Revenue" },
  { id: 10, code: "5001", accountName: "Vendor Expense", category: "Expense", type: "Expense" },
];

const mkEntry = (
  id: string,
  date: string,
  accountId: number,
  debitAmount: number,
  creditAmount: number
): AccountBookEntry => ({
  id,
  date,
  accountId,
  debitAmount,
  creditAmount,
  description: id,
  amount: debitAmount || creditAmount,
  reference: id,
  transactionType: debitAmount > 0 ? "DEBIT" : "CREDIT",
  category: "",
  mode: "JOURNAL_ENTRY",
});

describe("computeBalanceSheetFromAggregates", () => {
  it("matches computeBalanceSheet identically across the July 1 fiscal year cutoff", () => {
    const entries: AccountBookEntry[] = [
      // Prior FY (before 2026-07-01): owner invests 100k cash, buys 20k equipment via loan
      mkEntry("e1", "2026-03-10T10:00:00.000Z", 1, 100000, 0),
      mkEntry("e2", "2026-03-10T10:00:00.000Z", 6, 0, 100000),
      mkEntry("e3", "2026-04-01T10:00:00.000Z", 3, 20000, 0),
      mkEntry("e4", "2026-04-01T10:00:00.000Z", 5, 0, 20000),
      // Prior FY revenue (15k cash) and expense (6k AP) -> prior net = +9k Retained Earnings
      mkEntry("e5", "2026-06-30T12:00:00.000Z", 1, 15000, 0),
      mkEntry("e6", "2026-06-30T12:00:00.000Z", 9, 0, 15000),
      mkEntry("e7", "2026-06-30T23:59:59.000Z", 10, 6000, 0),
      mkEntry("e8", "2026-06-30T23:59:59.000Z", 4, 0, 6000),
      // Current FY (on/after 2026-07-01): revenue (40k AR) and expense (12k cash) -> CYE = +28k
      mkEntry("e9", "2026-07-01T00:00:00.000Z", 2, 40000, 0),
      mkEntry("e10", "2026-07-01T00:00:00.000Z", 9, 0, 40000),
      mkEntry("e11", "2026-10-15T09:00:00.000Z", 10, 12000, 0),
      mkEntry("e12", "2026-10-15T09:00:00.000Z", 1, 0, 12000),
    ];

    const fromEntries = computeBalanceSheet(sampleAccounts, entries, "2026-12-27");

    const aggregates: BalanceSheetAggregateRow[] = [
      { accountId: 1, isCurrentFy: false, totalDebit: 115000, totalCredit: 0 },
      { accountId: 1, isCurrentFy: true, totalDebit: 0, totalCredit: 12000 },
      { accountId: 2, isCurrentFy: true, totalDebit: 40000, totalCredit: 0 },
      { accountId: 3, isCurrentFy: false, totalDebit: 20000, totalCredit: 0 },
      { accountId: 4, isCurrentFy: false, totalDebit: 0, totalCredit: 6000 },
      { accountId: 5, isCurrentFy: false, totalDebit: 0, totalCredit: 20000 },
      { accountId: 6, isCurrentFy: false, totalDebit: 0, totalCredit: 100000 },
      { accountId: 9, isCurrentFy: false, totalDebit: 0, totalCredit: 15000 },
      { accountId: 9, isCurrentFy: true, totalDebit: 0, totalCredit: 40000 },
      { accountId: 10, isCurrentFy: false, totalDebit: 6000, totalCredit: 0 },
      { accountId: 10, isCurrentFy: true, totalDebit: 12000, totalCredit: 0 },
    ];

    const fromAgg = computeBalanceSheetFromAggregates(sampleAccounts, aggregates);

    expect(fromAgg).toEqual(fromEntries);
    expect(fromAgg.assets.total).toBe(163000);
    expect(fromAgg.liabilities.total).toBe(26000);
    expect(fromAgg.totalEquity).toBe(137000);
    expect(fromAgg.assets.total).toBe(fromAgg.totalLiabilitiesAndEquity);

    const cye = fromAgg.equity.find((a) => a.accountCode === "3103");
    const re = fromAgg.equity.find((a) => a.accountCode === "3102");
    expect(cye?.balance).toBe(28000);
    expect(re?.balance).toBe(9000);
  });

  it("handles missing Retained Earnings and Current Year Earnings definitions while staying balanced", () => {
    const minimalAccounts = sampleAccounts.filter((a) => a.id !== 7 && a.id !== 8);
    const aggregates: BalanceSheetAggregateRow[] = [
      { accountId: 1, isCurrentFy: true, totalDebit: 5000, totalCredit: 2000 },
      { accountId: 9, isCurrentFy: true, totalDebit: 0, totalCredit: 5000 },
      { accountId: 10, isCurrentFy: false, totalDebit: 1000, totalCredit: 0 },
      { accountId: 10, isCurrentFy: true, totalDebit: 2000, totalCredit: 0 },
      { accountId: 4, isCurrentFy: false, totalDebit: 0, totalCredit: 1000 },
    ];

    const result = computeBalanceSheetFromAggregates(minimalAccounts, aggregates);

    expect(result.assets.total).toBe(3000);
    expect(result.liabilities.total).toBe(1000);
    expect(result.totalEquity).toBe(2000);
    expect(result.assets.total).toBe(result.totalLiabilitiesAndEquity);
    expect(result.equity.find((e) => e.accountCode === "3103")?.balance).toBe(3000);
    expect(result.equity.find((e) => e.accountCode === "3102")?.balance).toBe(-1000);
  });
});
