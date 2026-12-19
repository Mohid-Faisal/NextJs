import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/auth/requirePermission";
import { orgWhere } from "@/lib/tenant/prismaScope";
import { money } from "@/lib/money";
import { cleanAllocationDescription } from "@/lib/reportPrint";

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

type PeriodKey =
  | "month"
  | "last3month"
  | "last6month"
  | "last12month"
  | "financialyear"
  | "custom"
  | "all";

function resolveDateRange(
  period: PeriodKey,
  fromDateParam: string | null,
  toDateParam: string | null
): {
  from: Date | null;
  to: Date;
  prevFrom: Date | null;
  prevTo: Date | null;
} {
  const now = new Date();
  const todayEnd = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    23,
    59,
    59,
    999
  );

  let from: Date | null = null;
  let to: Date = todayEnd;

  switch (period) {
    case "month":
      from = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
      break;
    case "last3month":
      from = new Date(now.getFullYear(), now.getMonth() - 3, 1, 0, 0, 0, 0);
      break;
    case "last6month":
      from = new Date(now.getFullYear(), now.getMonth() - 6, 1, 0, 0, 0, 0);
      break;
    case "last12month":
      from = new Date(
        now.getFullYear(),
        now.getMonth() - 12,
        now.getDate(),
        0,
        0,
        0,
        0
      );
      break;
    case "financialyear":
      from =
        now.getMonth() >= 6
          ? new Date(now.getFullYear(), 6, 1, 0, 0, 0, 0)
          : new Date(now.getFullYear() - 1, 6, 1, 0, 0, 0, 0);
      break;
    case "custom":
      if (fromDateParam && toDateParam) {
        const parsedFrom = new Date(fromDateParam);
        const parsedTo = new Date(toDateParam);
        if (!isNaN(parsedFrom.getTime()) && !isNaN(parsedTo.getTime())) {
          from = parsedFrom;
          to = parsedTo;
        }
      }
      break;
    case "all":
    default:
      from = null;
      break;
  }

  let prevFrom: Date | null = null;
  let prevTo: Date | null = null;
  if (from) {
    const durationMs = Math.max(1, to.getTime() - from.getTime());
    prevTo = new Date(from.getTime() - 1);
    prevFrom = new Date(prevTo.getTime() - durationMs);
  }

  return { from, to, prevFrom, prevTo };
}

function monthKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

function monthLabel(key: string): string {
  const [y, m] = key.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString("en-US", {
    month: "short",
    year: "2-digit",
  });
}

function pctChange(current: number, previous: number | null): number | null {
  if (previous === null || Math.abs(previous) < 0.005) return null;
  return round2(((current - previous) / Math.abs(previous)) * 100);
}

export async function GET(request: NextRequest) {
  const auth = await requirePermission(request, "manage_billing");
  if (auth.error) return auth.error;
  const session = auth.session;

  const url = new URL(request.url);
  const period = (url.searchParams.get("period") || "last6month") as PeriodKey;
  const fromDateParam = url.searchParams.get("fromDate");
  const toDateParam = url.searchParams.get("toDate");

  const { from, to, prevFrom, prevTo } = resolveDateRange(
    period,
    fromDateParam,
    toDateParam
  );

  try {
    const dateFilter = from ? { gte: from, lte: to } : { lte: to };
    const prevDateFilter =
      prevFrom && prevTo ? { gte: prevFrom, lte: prevTo } : null;

    // Trend window: if "all", show last 12 months; otherwise use selected range
    const trendStart =
      from ??
      new Date(
        to.getFullYear(),
        to.getMonth() - 11,
        1,
        0,
        0,
        0,
        0
      );

    const [
      accounts,
      periodLines,
      prevPeriodLines,
      allBalanceLines,
      periodPayments,
      prevPeriodPayments,
      trendLines,
      trendPayments,
      customers,
      vendors,
      invoiceStatusGroups,
      recentPayments,
    ] = await Promise.all([
      prisma.chartOfAccount.findMany({
        where: orgWhere(session, { isActive: true }),
        select: { id: true, code: true, accountName: true, category: true, type: true },
      }),
      prisma.journalEntryLine.findMany({
        where: {
          journalEntry: {
            ...orgWhere(session),
            date: dateFilter,
          },
        },
        select: {
          accountId: true,
          debitAmount: true,
          creditAmount: true,
        },
      }),
      prevDateFilter
        ? prisma.journalEntryLine.findMany({
            where: {
              journalEntry: {
                ...orgWhere(session),
                date: prevDateFilter,
              },
            },
            select: {
              accountId: true,
              debitAmount: true,
              creditAmount: true,
            },
          })
        : Promise.resolve([]),
      prisma.journalEntryLine.findMany({
        where: {
          journalEntry: {
            ...orgWhere(session),
            date: { lte: to },
          },
        },
        select: {
          accountId: true,
          debitAmount: true,
          creditAmount: true,
        },
      }),
      prisma.payment.findMany({
        where: orgWhere(session, { date: dateFilter }),
        select: {
          transactionType: true,
          amount: true,
          mode: true,
          toPartyType: true,
        },
      }),
      prevDateFilter
        ? prisma.payment.findMany({
            where: orgWhere(session, { date: prevDateFilter }),
            select: {
              transactionType: true,
              amount: true,
            },
          })
        : Promise.resolve([]),
      prisma.journalEntryLine.findMany({
        where: {
          journalEntry: {
            ...orgWhere(session),
            date: { gte: trendStart, lte: to },
          },
        },
        select: {
          accountId: true,
          debitAmount: true,
          creditAmount: true,
          journalEntry: { select: { date: true } },
        },
      }),
      prisma.payment.findMany({
        where: orgWhere(session, { date: { gte: trendStart, lte: to } }),
        select: {
          date: true,
          transactionType: true,
          amount: true,
        },
      }),
      prisma.customers.findMany({
        where: orgWhere(session),
        select: {
          id: true,
          CompanyName: true,
          PersonName: true,
          currentBalance: true,
          creditLimit: true,
        },
      }),
      prisma.vendors.findMany({
        where: orgWhere(session),
        select: {
          id: true,
          CompanyName: true,
          PersonName: true,
          currentBalance: true,
          creditLimit: true,
        },
      }),
      prisma.invoice.groupBy({
        by: ["status"],
        where: orgWhere(session, {
          customerId: { not: null },
          status: { not: "Cancelled" },
          invoiceDate: dateFilter,
        }),
        _count: { _all: true },
        _sum: { totalAmount: true },
      }),
      prisma.payment.findMany({
        where: orgWhere(session, { date: dateFilter }),
        orderBy: { date: "desc" },
        take: 8,
        select: {
          id: true,
          transactionType: true,
          category: true,
          date: true,
          amount: true,
          fromPartyType: true,
          fromCustomer: true,
          toPartyType: true,
          toVendor: true,
          mode: true,
          reference: true,
          invoice: true,
          description: true,
        },
      }),
    ]);

    const accountMap = new Map(accounts.map((a) => [a.id, a]));

    // 1. P&L KPIs (current & previous)
    let totalRevenue = 0;
    let totalExpense = 0;
    const revenueByAccount = new Map<string, number>();
    const expenseByAccount = new Map<string, number>();

    for (const line of periodLines) {
      const acc = accountMap.get(line.accountId);
      if (!acc) continue;
      const debit = money(line.debitAmount);
      const credit = money(line.creditAmount);
      if (acc.category === "Revenue") {
        const net = credit - debit;
        totalRevenue += net;
        revenueByAccount.set(
          acc.accountName,
          (revenueByAccount.get(acc.accountName) || 0) + net
        );
      } else if (acc.category === "Expense") {
        const net = debit - credit;
        totalExpense += net;
        expenseByAccount.set(
          acc.accountName,
          (expenseByAccount.get(acc.accountName) || 0) + net
        );
      }
    }

    totalRevenue = round2(totalRevenue);
    totalExpense = round2(totalExpense);
    const netProfit = round2(totalRevenue - totalExpense);
    const profitMargin =
      totalRevenue > 0 ? round2((netProfit / totalRevenue) * 100) : 0;

    let prevRevenue: number | null = prevDateFilter ? 0 : null;
    let prevExpense: number | null = prevDateFilter ? 0 : null;
    if (prevDateFilter) {
      for (const line of prevPeriodLines) {
        const acc = accountMap.get(line.accountId);
        if (!acc) continue;
        const debit = money(line.debitAmount);
        const credit = money(line.creditAmount);
        if (acc.category === "Revenue") {
          prevRevenue = (prevRevenue ?? 0) + (credit - debit);
        } else if (acc.category === "Expense") {
          prevExpense = (prevExpense ?? 0) + (debit - credit);
        }
      }
      prevRevenue = round2(prevRevenue ?? 0);
      prevExpense = round2(prevExpense ?? 0);
    }
    const prevNetProfit =
      prevRevenue !== null && prevExpense !== null
        ? round2(prevRevenue - prevExpense)
        : null;

    // 2. Balance sheet snapshot as of `to`
    let totalAssets = 0;
    let totalLiabilities = 0;
    let totalEquity = 0;
    let cashAndBankBalance = 0;

    for (const line of allBalanceLines) {
      const acc = accountMap.get(line.accountId);
      if (!acc) continue;
      const debit = money(line.debitAmount);
      const credit = money(line.creditAmount);
      if (acc.category === "Asset") {
        const net = debit - credit;
        totalAssets += net;
        if (
          /cash|bank/i.test(acc.accountName) ||
          /cash|bank/i.test(acc.type)
        ) {
          cashAndBankBalance += net;
        }
      } else if (acc.category === "Liability") {
        totalLiabilities += credit - debit;
      } else if (acc.category === "Equity") {
        totalEquity += credit - debit;
      } else if (acc.category === "Revenue") {
        totalEquity += credit - debit;
      } else if (acc.category === "Expense") {
        totalEquity -= debit - credit;
      }
    }

    // 3. Cash flow & payment mode breakdown
    let cashInflow = 0;
    let cashOutflow = 0;
    let vendorPaymentsTotal = 0;
    const modeTotals = new Map<string, { inflow: number; outflow: number; count: number }>();

    for (const p of periodPayments) {
      const amt = money(p.amount);
      const modeKey = p.mode || "OTHER";
      const entry = modeTotals.get(modeKey) || { inflow: 0, outflow: 0, count: 0 };
      entry.count += 1;

      if (p.transactionType === "INCOME") {
        cashInflow += amt;
        entry.inflow += amt;
      } else if (p.transactionType === "EXPENSE") {
        cashOutflow += amt;
        entry.outflow += amt;
        if (p.toPartyType === "VENDOR") {
          vendorPaymentsTotal += amt;
        }
      }
      modeTotals.set(modeKey, entry);
    }

    cashInflow = round2(cashInflow);
    cashOutflow = round2(cashOutflow);
    const netCashFlow = round2(cashInflow - cashOutflow);

    let prevNetCashFlow: number | null = prevDateFilter ? 0 : null;
    if (prevDateFilter) {
      let pIn = 0;
      let pOut = 0;
      for (const p of prevPeriodPayments) {
        const amt = money(p.amount);
        if (p.transactionType === "INCOME") pIn += amt;
        else if (p.transactionType === "EXPENSE") pOut += amt;
      }
      prevNetCashFlow = round2(pIn - pOut);
    }

    // 4. Monthly trend (P&L + Cash Flow)
    const monthBuckets = new Map<
      string,
      {
        monthKey: string;
        month: string;
        revenue: number;
        expenses: number;
        netProfit: number;
        cashInflow: number;
        cashOutflow: number;
      }
    >();

    const cursor = new Date(
      trendStart.getFullYear(),
      trendStart.getMonth(),
      1
    );
    const endCursor = new Date(to.getFullYear(), to.getMonth(), 1);
    while (cursor <= endCursor) {
      const k = monthKey(cursor);
      monthBuckets.set(k, {
        monthKey: k,
        month: monthLabel(k),
        revenue: 0,
        expenses: 0,
        netProfit: 0,
        cashInflow: 0,
        cashOutflow: 0,
      });
      cursor.setMonth(cursor.getMonth() + 1);
    }

    for (const line of trendLines) {
      const acc = accountMap.get(line.accountId);
      if (!acc) continue;
      const k = monthKey(new Date(line.journalEntry.date));
      const bucket = monthBuckets.get(k);
      if (!bucket) continue;
      const debit = money(line.debitAmount);
      const credit = money(line.creditAmount);
      if (acc.category === "Revenue") {
        bucket.revenue += credit - debit;
      } else if (acc.category === "Expense") {
        bucket.expenses += debit - credit;
      }
    }

    for (const p of trendPayments) {
      const k = monthKey(new Date(p.date));
      const bucket = monthBuckets.get(k);
      if (!bucket) continue;
      const amt = money(p.amount);
      if (p.transactionType === "INCOME") bucket.cashInflow += amt;
      else if (p.transactionType === "EXPENSE") bucket.cashOutflow += amt;
    }

    const monthlyTrend = Array.from(monthBuckets.values()).map((b) => ({
      ...b,
      revenue: round2(b.revenue),
      expenses: round2(b.expenses),
      netProfit: round2(b.revenue - b.expenses),
      cashInflow: round2(b.cashInflow),
      cashOutflow: round2(b.cashOutflow),
    }));

    // 5. Receivables & Payables
    const customerBalances = customers.map((c) => ({
      id: c.id,
      companyName: c.CompanyName,
      contactPerson: c.PersonName || "-",
      balance: round2(money(c.currentBalance)),
      creditLimit: round2(money(c.creditLimit)),
    }));
    const totalReceivables = round2(
      customerBalances
        .filter((c) => c.balance > 0)
        .reduce((s, c) => s + c.balance, 0)
    );
    const activeDebtorsCount = customerBalances.filter((c) => c.balance > 0).length;
    const topReceivables = customerBalances
      .filter((c) => c.balance > 0)
      .sort((a, b) => b.balance - a.balance)
      .slice(0, 6);

    const vendorBalances = vendors.map((v) => ({
      id: v.id,
      companyName: v.CompanyName,
      contactPerson: v.PersonName || "-",
      balance: round2(money(v.currentBalance)),
      creditLimit: round2(money(v.creditLimit)),
    }));
    const totalPayables = round2(
      vendorBalances
        .filter((v) => v.balance > 0)
        .reduce((s, v) => s + v.balance, 0)
    );
    const activeCreditorsCount = vendorBalances.filter((v) => v.balance > 0).length;
    const topPayables = vendorBalances
      .filter((v) => v.balance > 0)
      .sort((a, b) => b.balance - a.balance)
      .slice(0, 6);

    // 6. Top revenue & expense breakdowns
    const expenseBreakdown = Array.from(expenseByAccount.entries())
      .map(([name, amount]) => ({ name, amount: round2(amount) }))
      .filter((item) => item.amount > 0)
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 7);

    const revenueBreakdown = Array.from(revenueByAccount.entries())
      .map(([name, amount]) => ({ name, amount: round2(amount) }))
      .filter((item) => item.amount > 0)
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 6);

    const paymentModes = Array.from(modeTotals.entries()).map(([mode, stats]) => ({
      mode,
      inflow: round2(stats.inflow),
      outflow: round2(stats.outflow),
      count: stats.count,
    }));

    const invoiceBreakdown = invoiceStatusGroups.map((g) => ({
      status: g.status,
      count: g._count._all,
      amount: round2(money(g._sum.totalAmount)),
    }));

    const recentActivity = recentPayments.map((p) => ({
      id: p.id,
      transactionType: p.transactionType,
      category: p.category,
      date: p.date.toISOString(),
      amount: round2(money(p.amount)),
      fromAccount: p.fromPartyType === "US" ? "Us" : p.fromCustomer || "-",
      toAccount: p.toPartyType === "US" ? "Us" : p.toVendor || "-",
      mode: p.mode || "-",
      reference: p.reference || "-",
      invoice: p.invoice || "-",
      description: cleanAllocationDescription(p.description),
    }));

    return NextResponse.json({
      period,
      range: {
        from: from ? from.toISOString() : null,
        to: to.toISOString(),
      },
      kpis: {
        totalRevenue,
        totalExpense,
        netProfit,
        profitMargin,
        cashInflow,
        cashOutflow,
        netCashFlow,
        vendorPaymentsTotal: round2(vendorPaymentsTotal),
        totalReceivables,
        activeDebtorsCount,
        totalPayables,
        activeCreditorsCount,
        changes: {
          revenuePct: pctChange(totalRevenue, prevRevenue),
          expensePct: pctChange(totalExpense, prevExpense),
          netProfitPct: pctChange(netProfit, prevNetProfit),
          netCashFlowPct: pctChange(netCashFlow, prevNetCashFlow),
        },
      },
      balanceSheet: {
        totalAssets: round2(totalAssets),
        totalLiabilities: round2(totalLiabilities),
        totalEquity: round2(totalEquity),
        cashAndBankBalance: round2(cashAndBankBalance),
        netWorkingPosition: round2(totalReceivables - totalPayables),
      },
      monthlyTrend,
      expenseBreakdown,
      revenueBreakdown,
      paymentModes,
      invoiceBreakdown,
      topReceivables,
      topPayables,
      recentActivity,
    });
  } catch (error) {
    console.error("Financial summary error:", error);
    return NextResponse.json(
      { error: "Failed to load financial summary" },
      { status: 500 }
    );
  }
}
