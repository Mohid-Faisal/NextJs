import { differenceInYears, eachYearOfInterval, endOfYear, format, startOfYear } from "date-fns";
import { generateSubPeriods } from "@/lib/accounts/periodDateRange";

export interface ChartOfAccount {
  id: number;
  code: string;
  accountName: string;
  category: string;
  type: string;
  debitRule?: string;
  creditRule?: string;
  description?: string;
  isActive?: boolean;
}

export interface AccountBalance {
  accountId: number;
  accountCode: string;
  accountName: string;
  category: string;
  type: string;
  balance: number;
  debitAmount: number;
  creditAmount: number;
}

export interface AccountBookEntry {
  id: string;
  date: string;
  description: string;
  amount: number;
  reference: string;
  transactionType: string;
  category: string;
  mode: string;
  accountName?: string;
  accountCode?: string;
  accountId?: number;
  journalEntryNumber?: string;
  debitAmount?: number;
  creditAmount?: number;
}

export interface PeriodResult {
  periodLabel: string;
  startDate: string;
  endDate: string;
  revenues: AccountBalance[];
  expenses: AccountBalance[];
  totalRevenue: number;
  costOfService: number;
  totalExpenses: number;
  grossProfit: number;
  netIncome: number;
}

export interface BalanceSheetAggregateRow {
  accountId: number;
  isCurrentFy: boolean;
  totalDebit: number;
  totalCredit: number;
}

export interface BalanceSheetResult {
  assets: { current: AccountBalance[]; fixed: AccountBalance[]; total: number };
  liabilities: { current: AccountBalance[]; nonCurrent: AccountBalance[]; total: number };
  equity: AccountBalance[];
  totalEquity: number;
  totalLiabilitiesAndEquity: number;
}

export function accountDelta(category: string, debit: number, credit: number): number {
  const d = Number(debit) || 0;
  const c = Number(credit) || 0;
  return category === "Liability" || category === "Equity" || category === "Revenue" ? c - d : d - c;
}

export function sumBalances(list: AccountBalance[]): number {
  return list.reduce((s, a) => s + a.balance, 0);
}

export function computeAccountBalances(
  accounts: ChartOfAccount[],
  entries: AccountBookEntry[],
  categories?: readonly string[]
): AccountBalance[] {
  const allowed = categories ? new Set(categories) : null;
  const map = new Map<number, AccountBalance>();
  const byId = new Map<number, ChartOfAccount>();
  const byCode = new Map<string, ChartOfAccount>();
  const byName = new Map<string, ChartOfAccount>();

  for (const acc of accounts) {
    byId.set(acc.id, acc);
    byCode.set(acc.code, acc);
    byName.set(acc.accountName.toLowerCase(), acc);
    if (!allowed || allowed.has(acc.category)) {
      map.set(acc.id, {
        accountId: acc.id, accountCode: acc.code, accountName: acc.accountName,
        category: acc.category, type: acc.type, balance: 0, debitAmount: 0, creditAmount: 0,
      });
    }
  }

  for (const entry of entries) {
    const acc =
      (entry.accountId ? byId.get(entry.accountId) : undefined) ||
      (entry.accountCode ? byCode.get(entry.accountCode) : undefined) ||
      (entry.accountName ? byName.get(entry.accountName.toLowerCase()) : undefined);
    const row = acc ? map.get(acc.id) : undefined;
    if (!acc || !row) continue;
    const d = Number(entry.debitAmount) || 0;
    const c = Number(entry.creditAmount) || 0;
    row.balance += accountDelta(acc.category, d, c);
    row.debitAmount += d;
    row.creditAmount += c;
  }
  return Array.from(map.values());
}

export function combineAccountBalances(arrays: AccountBalance[][]): AccountBalance[] {
  const map = new Map<number, AccountBalance>();
  for (const list of arrays) {
    for (const item of list) {
      const ex = map.get(item.accountId);
      if (ex) {
        ex.balance += item.balance;
        ex.debitAmount += item.debitAmount;
        ex.creditAmount += item.creditAmount;
      } else {
        map.set(item.accountId, { ...item });
      }
    }
  }
  return Array.from(map.values());
}

export function summarizeIncomePeriod(
  balances: AccountBalance[],
  periodLabel: string,
  startDate: string,
  endDate: string
): PeriodResult {
  const revenues = balances.filter((a) => a.category === "Revenue");
  const expenses = balances.filter((a) => a.category === "Expense");
  const costOfService = expenses.find((a) => a.accountName === "Vendor Expense")?.balance ?? 0;
  const totalRevenue = sumBalances(revenues);
  const totalExpenses = sumBalances(expenses);
  return {
    periodLabel, startDate, endDate, revenues, expenses, totalRevenue, costOfService,
    totalExpenses, grossProfit: totalRevenue - costOfService, netIncome: totalRevenue - totalExpenses,
  };
}

export function buildComparativeSlices(
  periodType: string,
  startDate: string,
  endDate: string
): Array<{ label: string; startDate: string; endDate: string }> {
  if (["last3month", "last6month", "year", "financialyear"].includes(periodType)) {
    return generateSubPeriods(startDate, endDate, "monthly");
  }
  if (periodType === "custom" && startDate && endDate) {
    const start = new Date(`${startDate}T00:00:00`);
    const end = new Date(`${endDate}T23:59:59`);
    if (!Number.isNaN(start.getTime()) && !Number.isNaN(end.getTime()) && differenceInYears(end, start) >= 1) {
      return eachYearOfInterval({ start, end }).map((yr) => ({
        label: format(yr, "yyyy"),
        startDate: yr.getFullYear() === start.getFullYear() ? startDate : format(startOfYear(yr), "yyyy-MM-dd"),
        endDate: yr.getFullYear() === end.getFullYear() ? endDate : format(endOfYear(yr), "yyyy-MM-dd"),
      }));
    }
  }
  return [];
}

/** Pure balance sheet builder from SQL-aggregated GL line totals (July 1 - June 30 FY rule). */
export function computeBalanceSheetFromAggregates(
  accounts: ChartOfAccount[],
  rows: BalanceSheetAggregateRow[]
): BalanceSheetResult {
  const byId = new Map(accounts.map((a) => [a.id, a]));
  const map = new Map<number, AccountBalance>();
  for (const acc of accounts) {
    if (acc.accountName.toLowerCase().includes("current year earning")) continue;
    map.set(acc.id, {
      accountId: acc.id, accountCode: acc.code, accountName: acc.accountName,
      category: acc.category, type: acc.type, balance: 0, debitAmount: 0, creditAmount: 0,
    });
  }

  let cyRev = 0, cyExp = 0, priorRev = 0, priorExp = 0;
  for (const r of rows) {
    const acc = byId.get(r.accountId);
    if (!acc) continue;
    const d = Number(r.totalDebit) || 0;
    const c = Number(r.totalCredit) || 0;
    if (acc.category === "Revenue") {
      if (r.isCurrentFy) cyRev += c - d;
      else priorRev += c - d;
      continue;
    }
    if (acc.category === "Expense") {
      if (r.isCurrentFy) cyExp += d - c;
      else priorExp += d - c;
      continue;
    }
    const row = map.get(r.accountId);
    if (!row) continue;
    row.balance += accountDelta(acc.category, d, c);
    row.debitAmount += d;
    row.creditAmount += c;
  }

  const all = Array.from(map.values());
  const matchKeywords = (acc: AccountBalance, typeKeys: string[], nameKeys: string[]) => {
    const t = (acc.type || "").toLowerCase();
    const n = acc.accountName.toLowerCase();
    return typeKeys.some((k) => t.includes(k)) || nameKeys.some((k) => n.includes(k));
  };

  const assets = all.filter((a) => a.category === "Asset");
  const fixedAssets = assets.filter((a) =>
    matchKeywords(a, ["fixed"], ["furniture", "equipment", "building", "facility", "warehousing"])
  );
  const fixedIds = new Set(fixedAssets.map((a) => a.accountId));
  const currentAssets = assets.filter((a) => !fixedIds.has(a.accountId));

  const liabilities = all.filter((a) => a.category === "Liability");
  const nonCurrentLiab = liabilities.filter((a) =>
    matchKeywords(a, ["non-current", "long"], ["loan", "mortgage"])
  );
  const ncIds = new Set(nonCurrentLiab.map((a) => a.accountId));
  const currentLiab = liabilities.filter((a) => !ncIds.has(a.accountId));

  const priorNet = priorRev - priorExp;
  let reFound = false;
  const equity: AccountBalance[] = all
    .filter((a) => a.category === "Equity")
    .map((acc) => {
      if (acc.accountName.toLowerCase().includes("retained earning")) {
        reFound = true;
        return { ...acc, balance: acc.balance + priorNet };
      }
      return acc;
    });

  if (!reFound) {
    const reDef = accounts.find((a) => a.accountName.toLowerCase().includes("retained earning"));
    equity.push({
      accountId: reDef?.id ?? -102, accountCode: reDef?.code ?? "3102",
      accountName: reDef?.accountName ?? "Retained Earnings",
      category: "Equity", type: "Equity", balance: priorNet, debitAmount: 0, creditAmount: 0,
    });
  }
  const cyeDef = accounts.find((a) => a.accountName.toLowerCase().includes("current year earning"));
  equity.unshift({
    accountId: cyeDef?.id ?? -101, accountCode: cyeDef?.code ?? "3103",
    accountName: cyeDef?.accountName ?? "Current Year Earnings",
    category: "Equity", type: "Equity", balance: cyRev - cyExp, debitAmount: 0, creditAmount: 0,
  });

  const totalAssets = sumBalances(assets);
  const totalLiabilities = sumBalances(liabilities);
  const totalEquity = sumBalances(equity);
  return {
    assets: { current: currentAssets, fixed: fixedAssets, total: totalAssets },
    liabilities: { current: currentLiab, nonCurrent: nonCurrentLiab, total: totalLiabilities },
    equity, totalEquity, totalLiabilitiesAndEquity: totalLiabilities + totalEquity,
  };
}

/** July 1 - June 30 FY cutoff balance sheet calculation with dynamic CYE & Retained Earnings. */
export function computeBalanceSheet(
  accounts: ChartOfAccount[],
  entries: AccountBookEntry[],
  asOfDate: string
): BalanceSheetResult {
  const [yrRaw, moRaw] = asOfDate.split("-").map(Number);
  const year = yrRaw || new Date().getFullYear();
  const fyStartDate = new Date(`${(moRaw || 1) - 1 >= 6 ? year : year - 1}-07-01T00:00:00.000Z`);

  const grouped = new Map<string, BalanceSheetAggregateRow>();
  for (const e of entries) {
    if (!e.accountId) continue;
    const dt = e.date ? new Date(e.date) : new Date(0);
    const isCurrentFy = dt >= fyStartDate;
    const key = `${e.accountId}:${isCurrentFy ? 1 : 0}`;
    const existing = grouped.get(key);
    const d = Number(e.debitAmount) || 0;
    const c = Number(e.creditAmount) || 0;
    if (existing) {
      existing.totalDebit += d;
      existing.totalCredit += c;
    } else {
      grouped.set(key, { accountId: e.accountId, isCurrentFy, totalDebit: d, totalCredit: c });
    }
  }
  return computeBalanceSheetFromAggregates(accounts, Array.from(grouped.values()));
}

export function formatWholeMoney(amount: number): string {
  return new Intl.NumberFormat("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 0 }).format(Number(amount || 0));
}

export function formatDateTime24(dateStr: string): string {
  return new Date(dateStr).toLocaleString("en-GB", {
    day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false,
  });
}

export function formatPaymentModeLabel(mode: string): string {
  return (mode || "OTHER").replace(/_/g, " ").toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
}

export function formatLongDate(ymd: string): string {
  const d = new Date(ymd);
  return Number.isNaN(d.getTime()) ? ymd : d.toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });
}
