import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import type { SessionPayload } from "@/lib/core/auth";
import { orgWhere } from "@/lib/core/tenant";
import { money, monthKey, monthLabel, pctChange, resolvePeriodRange, round2 } from "@/lib/core/format";
import { cleanAllocationDescription } from "@/lib/reportPrint";

const VALID_PERIODS = new Set(["month", "last3month", "last6month", "last12month", "financialyear", "custom", "all"]);

function parseReportRange(searchParams: URLSearchParams, defaultPeriod: string, strict = false) {
  const raw = searchParams.get("period") || defaultPeriod;
  const period = strict && !VALID_PERIODS.has(raw) ? defaultPeriod : raw;
  const { from, to, prevFrom, prevTo } = resolvePeriodRange(period, searchParams.get("fromDate"), searchParams.get("toDate"));
  return {
    period,
    from,
    to,
    dateFilter: from ? { gte: from, lte: to } : { lte: to },
    prevDateFilter: prevFrom && prevTo ? { gte: prevFrom, lte: prevTo } : null,
  };
}

const sharePct = (amount: number, total: number) => (total > 0 ? round2((amount / total) * 100) : 0);

function monthKeysBetween(start: Date, end: Date): string[] {
  const keys: string[] = [];
  const cursor = new Date(start.getFullYear(), start.getMonth(), 1);
  const endCursor = new Date(end.getFullYear(), end.getMonth(), 1);
  while (cursor <= endCursor) {
    keys.push(monthKey(cursor));
    cursor.setMonth(cursor.getMonth() + 1);
  }
  return keys;
}

function addCountAmt(map: Map<string, { amount: number; count: number }>, key: string, amt: number) {
  const e = map.get(key) || { amount: 0, count: 0 };
  e.amount += amt;
  e.count += 1;
  map.set(key, e);
}

function formatPartyRow(r: { id: number; CompanyName: string; PersonName: string | null; currentBalance: unknown; creditLimit: unknown }) {
  return {
    id: r.id,
    companyName: r.CompanyName,
    contactPerson: r.PersonName || "-",
    balance: round2(money(r.currentBalance)),
    creditLimit: round2(money(r.creditLimit)),
  };
}

export async function getFinancialSummary(session: SessionPayload, searchParams: URLSearchParams) {
  const { period, from, to, dateFilter, prevDateFilter } = parseReportRange(searchParams, "last6month");
  const trendStart = from ?? new Date(to.getFullYear(), to.getMonth() - 11, 1, 0, 0, 0, 0);
  const orgId = session.organizationId;
  type RawLineSum = { accountId: number | bigint; totalDebit: unknown; totalCredit: unknown };
  type RawTrendLineSum = { accountId: number | bigint; ym: string | null; totalDebit: unknown; totalCredit: unknown };
  type RawPayGroup = { transactionType: string; mode: string; isVendor: number | bigint; totalAmount: unknown; cnt: number | bigint };
  type RawPrevPayGroup = { transactionType: string; totalAmount: unknown };
  type RawTrendPayGroup = { ym: string | null; transactionType: string; totalAmount: unknown };

  const periodDateCond = from
    ? Prisma.sql`j.date >= ${from} AND j.date <= ${to}`
    : Prisma.sql`j.date <= ${to}`;
  const payPeriodDateCond = from
    ? Prisma.sql`date >= ${from} AND date <= ${to}`
    : Prisma.sql`date <= ${to}`;
  const positivePartyFilter = orgWhere(session, { currentBalance: { gte: 0.005 } });

  const [
    accounts, periodLines, prevPeriodLines, allBalanceLines, periodPaymentGroups, prevPeriodPaymentGroups,
    trendLines, trendPaymentGroups, customerAgg, topCustomers, vendorAgg, topVendors, invoiceStatusGroups, recentPayments,
  ] = await Promise.all([
    prisma.chartOfAccount.findMany({ where: orgWhere(session, { isActive: true }), select: { id: true, code: true, accountName: true, category: true, type: true } }),
    prisma.$queryRaw<RawLineSum[]>(Prisma.sql`
      SELECT l.accountId AS accountId, COALESCE(SUM(l.debitAmount), 0) AS totalDebit, COALESCE(SUM(l.creditAmount), 0) AS totalCredit
      FROM \`JournalEntryLine\` l
      INNER JOIN \`JournalEntry\` j ON j.id = l.journalEntryId
      WHERE j.organizationId = ${orgId} AND ${periodDateCond}
      GROUP BY l.accountId
    `),
    prevDateFilter
      ? prisma.$queryRaw<RawLineSum[]>(Prisma.sql`
          SELECT l.accountId AS accountId, COALESCE(SUM(l.debitAmount), 0) AS totalDebit, COALESCE(SUM(l.creditAmount), 0) AS totalCredit
          FROM \`JournalEntryLine\` l
          INNER JOIN \`JournalEntry\` j ON j.id = l.journalEntryId
          WHERE j.organizationId = ${orgId} AND j.date >= ${prevDateFilter.gte} AND j.date <= ${prevDateFilter.lte}
          GROUP BY l.accountId
        `)
      : Promise.resolve([] as RawLineSum[]),
    prisma.$queryRaw<RawLineSum[]>(Prisma.sql`
      SELECT l.accountId AS accountId, COALESCE(SUM(l.debitAmount), 0) AS totalDebit, COALESCE(SUM(l.creditAmount), 0) AS totalCredit
      FROM \`JournalEntryLine\` l
      INNER JOIN \`JournalEntry\` j ON j.id = l.journalEntryId
      WHERE j.organizationId = ${orgId} AND j.date <= ${to}
      GROUP BY l.accountId
    `),
    prisma.$queryRaw<RawPayGroup[]>(Prisma.sql`
      SELECT
        transactionType,
        COALESCE(mode, 'OTHER') AS mode,
        CASE WHEN toPartyType = 'VENDOR' THEN 1 ELSE 0 END AS isVendor,
        COALESCE(SUM(amount), 0) AS totalAmount,
        COUNT(*) AS cnt
      FROM \`Payment\`
      WHERE organizationId = ${orgId} AND ${payPeriodDateCond}
      GROUP BY transactionType, COALESCE(mode, 'OTHER'), CASE WHEN toPartyType = 'VENDOR' THEN 1 ELSE 0 END
    `),
    prevDateFilter
      ? prisma.$queryRaw<RawPrevPayGroup[]>(Prisma.sql`
          SELECT transactionType, COALESCE(SUM(amount), 0) AS totalAmount
          FROM \`Payment\`
          WHERE organizationId = ${orgId} AND date >= ${prevDateFilter.gte} AND date <= ${prevDateFilter.lte}
          GROUP BY transactionType
        `)
      : Promise.resolve([] as RawPrevPayGroup[]),
    prisma.$queryRaw<RawTrendLineSum[]>(Prisma.sql`
      SELECT l.accountId AS accountId, DATE_FORMAT(j.date, '%Y-%m') AS ym, COALESCE(SUM(l.debitAmount), 0) AS totalDebit, COALESCE(SUM(l.creditAmount), 0) AS totalCredit
      FROM \`JournalEntryLine\` l
      INNER JOIN \`JournalEntry\` j ON j.id = l.journalEntryId
      WHERE j.organizationId = ${orgId} AND j.date >= ${trendStart} AND j.date <= ${to}
      GROUP BY l.accountId, DATE_FORMAT(j.date, '%Y-%m')
    `),
    prisma.$queryRaw<RawTrendPayGroup[]>(Prisma.sql`
      SELECT DATE_FORMAT(date, '%Y-%m') AS ym, transactionType, COALESCE(SUM(amount), 0) AS totalAmount
      FROM \`Payment\`
      WHERE organizationId = ${orgId} AND date >= ${trendStart} AND date <= ${to}
      GROUP BY DATE_FORMAT(date, '%Y-%m'), transactionType
    `),
    prisma.customers.aggregate({ where: positivePartyFilter, _sum: { currentBalance: true }, _count: { _all: true } }),
    prisma.customers.findMany({ where: positivePartyFilter, orderBy: { currentBalance: "desc" }, take: 6, select: { id: true, CompanyName: true, PersonName: true, currentBalance: true, creditLimit: true } }),
    prisma.vendors.aggregate({ where: positivePartyFilter, _sum: { currentBalance: true }, _count: { _all: true } }),
    prisma.vendors.findMany({ where: positivePartyFilter, orderBy: { currentBalance: "desc" }, take: 6, select: { id: true, CompanyName: true, PersonName: true, currentBalance: true, creditLimit: true } }),
    prisma.invoice.groupBy({ by: ["status"], where: orgWhere(session, { customerId: { not: null }, status: { not: "Cancelled" }, invoiceDate: dateFilter }), _count: { _all: true }, _sum: { totalAmount: true } }),
    prisma.payment.findMany({
      where: orgWhere(session, { date: dateFilter }),
      orderBy: { date: "desc" },
      take: 8,
      select: { id: true, transactionType: true, category: true, date: true, amount: true, fromPartyType: true, fromCustomer: true, toPartyType: true, toVendor: true, mode: true, reference: true, invoice: true, description: true },
    }),
  ]);

  const accountMap = new Map(accounts.map((a) => [a.id, a]));
  const revenueByAccount = new Map<string, number>();
  const expenseByAccount = new Map<string, number>();
  let totalRevenue = 0;
  let totalExpense = 0;
  for (const l of periodLines) {
    const acc = accountMap.get(Number(l.accountId));
    if (!acc) continue;
    const d = Number(l.totalDebit) || 0;
    const c = Number(l.totalCredit) || 0;
    if (acc.category === "Revenue") {
      totalRevenue += c - d;
      revenueByAccount.set(acc.accountName, (revenueByAccount.get(acc.accountName) || 0) + (c - d));
    } else if (acc.category === "Expense") {
      totalExpense += d - c;
      expenseByAccount.set(acc.accountName, (expenseByAccount.get(acc.accountName) || 0) + (d - c));
    }
  }
  totalRevenue = round2(totalRevenue);
  totalExpense = round2(totalExpense);
  const netProfit = round2(totalRevenue - totalExpense);
  const profitMargin = totalRevenue > 0 ? round2((netProfit / totalRevenue) * 100) : 0;

  let prevRevenue: number | null = prevDateFilter ? 0 : null;
  let prevExpense: number | null = prevDateFilter ? 0 : null;
  if (prevDateFilter) {
    for (const l of prevPeriodLines) {
      const acc = accountMap.get(Number(l.accountId));
      if (!acc) continue;
      const d = Number(l.totalDebit) || 0;
      const c = Number(l.totalCredit) || 0;
      if (acc.category === "Revenue") prevRevenue = (prevRevenue ?? 0) + (c - d);
      else if (acc.category === "Expense") prevExpense = (prevExpense ?? 0) + (d - c);
    }
    prevRevenue = round2(prevRevenue ?? 0);
    prevExpense = round2(prevExpense ?? 0);
  }
  const prevNetProfit = prevRevenue !== null && prevExpense !== null ? round2(prevRevenue - prevExpense) : null;

  let totalAssets = 0;
  let totalLiabilities = 0;
  let totalEquity = 0;
  let cashAndBankBalance = 0;
  for (const l of allBalanceLines) {
    const acc = accountMap.get(Number(l.accountId));
    if (!acc) continue;
    const d = Number(l.totalDebit) || 0;
    const c = Number(l.totalCredit) || 0;
    if (acc.category === "Asset") {
      totalAssets += d - c;
      if (/cash|bank/i.test(acc.accountName) || /cash|bank/i.test(acc.type)) cashAndBankBalance += d - c;
    } else if (acc.category === "Liability") totalLiabilities += c - d;
    else if (acc.category === "Equity" || acc.category === "Revenue") totalEquity += c - d;
    else if (acc.category === "Expense") totalEquity -= d - c;
  }

  let cashInflow = 0;
  let cashOutflow = 0;
  let vendorPaymentsTotal = 0;
  const modeTotals = new Map<string, { inflow: number; outflow: number; count: number }>();
  for (const g of periodPaymentGroups) {
    const amt = Number(g.totalAmount) || 0;
    const cnt = Number(g.cnt) || 0;
    const key = g.mode || "OTHER";
    const entry = modeTotals.get(key) || { inflow: 0, outflow: 0, count: 0 };
    entry.count += cnt;
    if (g.transactionType === "INCOME") {
      cashInflow += amt;
      entry.inflow += amt;
    } else if (g.transactionType === "EXPENSE") {
      cashOutflow += amt;
      entry.outflow += amt;
      if (Number(g.isVendor) === 1) vendorPaymentsTotal += amt;
    }
    modeTotals.set(key, entry);
  }
  cashInflow = round2(cashInflow);
  cashOutflow = round2(cashOutflow);
  const netCashFlow = round2(cashInflow - cashOutflow);

  let prevNetCashFlow: number | null = prevDateFilter ? 0 : null;
  if (prevDateFilter) {
    let pNet = 0;
    for (const g of prevPeriodPaymentGroups) {
      const amt = Number(g.totalAmount) || 0;
      if (g.transactionType === "INCOME") pNet += amt;
      else if (g.transactionType === "EXPENSE") pNet -= amt;
    }
    prevNetCashFlow = round2(pNet);
  }

  const monthBuckets = new Map(
    monthKeysBetween(trendStart, to).map((k) => [k, { monthKey: k, month: monthLabel(k), revenue: 0, expenses: 0, netProfit: 0, cashInflow: 0, cashOutflow: 0 }])
  );
  for (const l of trendLines) {
    const acc = accountMap.get(Number(l.accountId));
    const b = acc && l.ym ? monthBuckets.get(String(l.ym)) : undefined;
    if (!acc || !b) continue;
    const d = Number(l.totalDebit) || 0;
    const c = Number(l.totalCredit) || 0;
    if (acc.category === "Revenue") b.revenue += c - d;
    else if (acc.category === "Expense") b.expenses += d - c;
  }
  for (const g of trendPaymentGroups) {
    const b = g.ym ? monthBuckets.get(String(g.ym)) : undefined;
    if (!b) continue;
    const amt = Number(g.totalAmount) || 0;
    if (g.transactionType === "INCOME") b.cashInflow += amt;
    else if (g.transactionType === "EXPENSE") b.cashOutflow += amt;
  }

  const recv = {
    total: round2(money(customerAgg._sum.currentBalance)),
    activeCount: customerAgg._count._all,
    top: topCustomers.map(formatPartyRow),
  };
  const pay = {
    total: round2(money(vendorAgg._sum.currentBalance)),
    activeCount: vendorAgg._count._all,
    top: topVendors.map(formatPartyRow),
  };
  const topMap = (m: Map<string, number>, limit: number) =>
    Array.from(m.entries()).map(([name, amount]) => ({ name, amount: round2(amount) })).filter((x) => x.amount > 0).sort((a, b) => b.amount - a.amount).slice(0, limit);

  return {
    period,
    range: { from: from ? from.toISOString() : null, to: to.toISOString() },
    kpis: {
      totalRevenue, totalExpense, netProfit, profitMargin, cashInflow, cashOutflow, netCashFlow,
      vendorPaymentsTotal: round2(vendorPaymentsTotal),
      totalReceivables: recv.total, activeDebtorsCount: recv.activeCount,
      totalPayables: pay.total, activeCreditorsCount: pay.activeCount,
      changes: {
        revenuePct: pctChange(totalRevenue, prevRevenue),
        expensePct: pctChange(totalExpense, prevExpense),
        netProfitPct: pctChange(netProfit, prevNetProfit),
        netCashFlowPct: pctChange(netCashFlow, prevNetCashFlow),
      },
    },
    balanceSheet: {
      totalAssets: round2(totalAssets), totalLiabilities: round2(totalLiabilities),
      totalEquity: round2(totalEquity), cashAndBankBalance: round2(cashAndBankBalance),
      netWorkingPosition: round2(recv.total - pay.total),
    },
    monthlyTrend: Array.from(monthBuckets.values()).map((b) => ({
      ...b, revenue: round2(b.revenue), expenses: round2(b.expenses),
      netProfit: round2(b.revenue - b.expenses), cashInflow: round2(b.cashInflow), cashOutflow: round2(b.cashOutflow),
    })),
    expenseBreakdown: topMap(expenseByAccount, 7),
    revenueBreakdown: topMap(revenueByAccount, 6),
    paymentModes: Array.from(modeTotals.entries()).map(([mode, s]) => ({ mode, inflow: round2(s.inflow), outflow: round2(s.outflow), count: s.count })),
    invoiceBreakdown: invoiceStatusGroups.map((g) => ({ status: g.status, count: g._count._all, amount: round2(money(g._sum.totalAmount)) })),
    topReceivables: recv.top,
    topPayables: pay.top,
    recentActivity: recentPayments.map((p) => ({
      id: p.id, transactionType: p.transactionType, category: p.category, date: p.date.toISOString(),
      amount: round2(money(p.amount)),
      fromAccount: p.fromPartyType === "US" ? "Us" : p.fromCustomer || "-",
      toAccount: p.toPartyType === "US" ? "Us" : p.toVendor || "-",
      mode: p.mode || "-", reference: p.reference || "-", invoice: p.invoice || "-",
      description: cleanAllocationDescription(p.description),
    })),
  };
}

export async function getExpensesReport(session: SessionPayload, searchParams: URLSearchParams) {
  const { period, from, to, dateFilter, prevDateFilter } = parseReportRange(searchParams, "all", true);
  const scopeParam = (searchParams.get("scope") || "all").toLowerCase();
  const categoryParam = (searchParams.get("category") || "all").trim();
  const modeParam = (searchParams.get("mode") || "all").trim();
  const searchParam = (searchParams.get("search") || "").trim().toLowerCase();
  const rawLimit = (searchParams.get("limit") || "").trim().toLowerCase();
  const rawPage = searchParams.get("page");
  const sortField = (searchParams.get("sortField") || "date").trim();
  const sortOrder = (searchParams.get("sortOrder") || "desc").trim().toLowerCase() === "asc" ? "asc" : "desc";
  const orgId = session.organizationId;

  const glDateCond = from
    ? Prisma.sql`j.date >= ${from} AND j.date <= ${to}`
    : Prisma.sql`j.date <= ${to}`;

  const prevConds: Prisma.Sql[] = prevDateFilter
    ? [
        Prisma.sql`organizationId = ${orgId}`,
        Prisma.sql`transactionType = 'EXPENSE'`,
        Prisma.sql`date >= ${prevDateFilter.gte}`,
        Prisma.sql`date <= ${prevDateFilter.lte}`,
      ]
    : [];
  if (prevDateFilter) {
    if (scopeParam === "vendor") prevConds.push(Prisma.sql`toPartyType = 'VENDOR'`);
    else if (scopeParam === "operating") prevConds.push(Prisma.sql`toPartyType <> 'VENDOR'`);
    if (categoryParam && categoryParam.toLowerCase() !== "all") {
      prevConds.push(Prisma.sql`COALESCE(NULLIF(TRIM(category), ''), 'Uncategorized') = ${categoryParam}`);
    }
    if (modeParam && modeParam.toLowerCase() !== "all") {
      prevConds.push(Prisma.sql`COALESCE(mode, 'OTHER') = ${modeParam}`);
    }
  }

  type RawPrevExpenseSum = { totalAmount: unknown };
  type RawGlExpenseRow = { accountId: number | bigint; totalDebit: unknown; totalCredit: unknown; entryCount: number | bigint };

  const [periodPayments, prevSumRows, expenseAccounts, glAggRows] = await Promise.all([
    prisma.payment.findMany({
      where: orgWhere(session, { transactionType: "EXPENSE", date: dateFilter }),
      orderBy: { date: "desc" },
      select: { id: true, category: true, date: true, amount: true, fromPartyType: true, fromCustomer: true, toPartyType: true, toVendorId: true, toVendor: true, mode: true, reference: true, invoice: true, description: true },
    }),
    prevDateFilter
      ? prisma.$queryRaw<RawPrevExpenseSum[]>(Prisma.sql`
          SELECT COALESCE(SUM(amount), 0) AS totalAmount
          FROM \`Payment\`
          WHERE ${Prisma.join(prevConds, " AND ")}
        `)
      : Promise.resolve(null),
    prisma.chartOfAccount.findMany({ where: orgWhere(session, { category: "Expense" }), orderBy: { code: "asc" }, select: { id: true, code: true, accountName: true, type: true } }),
    prisma.$queryRaw<RawGlExpenseRow[]>(Prisma.sql`
      SELECT
        l.accountId AS accountId,
        COALESCE(SUM(l.debitAmount), 0) AS totalDebit,
        COALESCE(SUM(l.creditAmount), 0) AS totalCredit,
        COUNT(*) AS entryCount
      FROM \`JournalEntryLine\` l
      INNER JOIN \`JournalEntry\` j ON j.id = l.journalEntryId
      INNER JOIN \`ChartOfAccount\` c ON c.id = l.accountId
      WHERE j.organizationId = ${orgId}
        AND c.organizationId = ${orgId}
        AND c.category = 'Expense'
        AND ${glDateCond}
      GROUP BY l.accountId
    `),
  ]);

  const categoriesSet = new Set<string>();
  const modesSet = new Set<string>();
  for (const p of periodPayments) {
    categoriesSet.add(p.category?.trim() || "Uncategorized");
    modesSet.add(p.mode || "OTHER");
  }

  const matchesFacets = (p: { toPartyType: string; category?: string | null; mode?: string | null }) => {
    if (scopeParam === "vendor" && p.toPartyType !== "VENDOR") return false;
    if (scopeParam === "operating" && p.toPartyType === "VENDOR") return false;
    const cat = p.category?.trim() || "Uncategorized";
    if (categoryParam && categoryParam.toLowerCase() !== "all" && cat !== categoryParam) return false;
    const mode = p.mode || "OTHER";
    return !(modeParam && modeParam.toLowerCase() !== "all" && mode !== modeParam);
  };

  const filtered = periodPayments.filter((p) => {
    if (!matchesFacets(p)) return false;
    if (!searchParam) return true;
    const hay = [p.category?.trim() || "Uncategorized", p.mode || "OTHER", p.toVendor || "", p.fromCustomer || "", p.reference || "", p.invoice || "", cleanAllocationDescription(p.description || "")].join(" ").toLowerCase();
    return hay.includes(searchParam);
  });

  let totalExpenses = 0;
  let operatingExpenses = 0;
  let vendorExpenses = 0;
  const categoryMap = new Map<string, { amount: number; count: number }>();
  const modeMap = new Map<string, { amount: number; count: number }>();
  const payeeMap = new Map<string, { amount: number; count: number; type: string }>();
  const monthMap = new Map<string, { operating: number; vendor: number; total: number; count: number }>();
  let earliestDate: Date | null = null;
  let latestDate: Date | null = null;

  for (const p of filtered) {
    const amt = round2(money(p.amount));
    const d = new Date(p.date);
    if (!earliestDate || d < earliestDate) earliestDate = d;
    if (!latestDate || d > latestDate) latestDate = d;

    totalExpenses += amt;
    const isVendor = p.toPartyType === "VENDOR";
    if (isVendor) vendorExpenses += amt;
    else operatingExpenses += amt;

    const cat = p.category?.trim() || "Uncategorized";
    addCountAmt(categoryMap, cat, amt);
    addCountAmt(modeMap, p.mode || "OTHER", amt);

    const payeeName = isVendor ? p.toVendor?.trim() || "Unknown Vendor" : p.toVendor?.trim() && p.toPartyType !== "US" ? p.toVendor.trim() : cat;
    const payeeKey = `${isVendor ? "VENDOR" : "DIRECT"}:${payeeName}`;
    const pe = payeeMap.get(payeeKey) || { amount: 0, count: 0, type: isVendor ? "Vendor" : "Direct" };
    pe.amount += amt;
    pe.count += 1;
    payeeMap.set(payeeKey, pe);

    const mk = monthKey(d);
    const mb = monthMap.get(mk) || { operating: 0, vendor: 0, total: 0, count: 0 };
    if (isVendor) mb.vendor += amt;
    else mb.operating += amt;
    mb.total += amt;
    mb.count += 1;
    monthMap.set(mk, mb);
  }

  let monthlyTrend: Array<{ monthKey: string; month: string; operating: number; vendor: number; total: number; count: number }> = [];
  if (from || earliestDate) {
    const startRef = from ? new Date(from) : new Date(earliestDate as Date);
    const endRef = from ? new Date(to) : new Date(latestDate || to);
    const maxStart = new Date(endRef.getFullYear(), endRef.getMonth() - 23, 1);
    monthlyTrend = monthKeysBetween(!from && startRef < maxStart ? maxStart : startRef, endRef).map((mk) => {
      const e = monthMap.get(mk);
      return { monthKey: mk, month: monthLabel(mk), operating: round2(e?.operating || 0), vendor: round2(e?.vendor || 0), total: round2(e?.total || 0), count: e?.count || 0 };
    });
  }

  totalExpenses = round2(totalExpenses);
  operatingExpenses = round2(operatingExpenses);
  vendorExpenses = round2(vendorExpenses);
  const transactionCount = filtered.length;
  const averageExpense = transactionCount > 0 ? round2(totalExpenses / transactionCount) : 0;
  const prevTotalExpenses = prevSumRows ? round2(Number(prevSumRows[0]?.totalAmount) || 0) : null;

  const categoryBreakdown = Array.from(categoryMap.entries())
    .map(([name, s]) => ({ name, amount: round2(s.amount), count: s.count, sharePct: sharePct(s.amount, totalExpenses) }))
    .sort((a, b) => b.amount - a.amount);
  const modeBreakdown = Array.from(modeMap.entries())
    .map(([mode, s]) => ({ mode, amount: round2(s.amount), count: s.count, sharePct: sharePct(s.amount, totalExpenses) }))
    .sort((a, b) => b.amount - a.amount);
  const topPayees = Array.from(payeeMap.entries())
    .map(([key, s]) => ({ name: key.slice(key.indexOf(":") + 1), type: s.type, amount: round2(s.amount), count: s.count, sharePct: sharePct(s.amount, totalExpenses) }))
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 8);

  const glTotals = new Map<number, { debit: number; credit: number; entryCount: number }>();
  let glTotalExpense = 0;
  for (const row of glAggRows) {
    const accountId = Number(row.accountId);
    const d = Number(row.totalDebit) || 0;
    const c = Number(row.totalCredit) || 0;
    const entryCount = Number(row.entryCount) || 0;
    glTotals.set(accountId, { debit: d, credit: c, entryCount });
    glTotalExpense += d - c;
  }
  glTotalExpense = round2(glTotalExpense);

  const mappedTransactions = filtered.map((p) => ({
    id: p.id, date: p.date.toISOString(), category: p.category?.trim() || "Uncategorized", partyType: p.toPartyType,
    payee: p.toPartyType === "VENDOR" ? p.toVendor?.trim() || "Unknown Vendor" : p.toVendor?.trim() && p.toPartyType !== "US" ? p.toVendor.trim() : p.fromPartyType === "CUSTOMER" ? p.fromCustomer?.trim() || "Customer" : "Direct Expense",
    toVendorId: p.toVendorId, mode: p.mode || "OTHER", reference: p.reference || "-", invoice: p.invoice || "-",
    description: cleanAllocationDescription(p.description || ""), amount: round2(money(p.amount)),
  }));

  mappedTransactions.sort((a, b) => {
    let av: string | number;
    let bv: string | number;
    if (sortField === "amount") {
      av = a.amount;
      bv = b.amount;
    } else if (sortField === "category" || sortField === "payee" || sortField === "mode") {
      av = a[sortField].toLowerCase();
      bv = b[sortField].toLowerCase();
    } else {
      av = new Date(a.date).getTime();
      bv = new Date(b.date).getTime();
    }
    if (av < bv) return sortOrder === "asc" ? -1 : 1;
    if (av > bv) return sortOrder === "asc" ? 1 : -1;
    return 0;
  });

  const hasPaging = rawLimit !== "" && rawLimit !== "all" && rawLimit !== "none" && /^\d+$/.test(rawLimit);
  const parsedLimit = hasPaging ? Math.max(1, Math.min(500, parseInt(rawLimit, 10))) : null;
  const parsedPage = rawPage && /^\d+$/.test(rawPage) ? Math.max(1, parseInt(rawPage, 10)) : 1;
  const transactions =
    parsedLimit !== null
      ? mappedTransactions.slice((parsedPage - 1) * parsedLimit, parsedPage * parsedLimit)
      : mappedTransactions;

  return {
    period,
    range: { from: from ? from.toISOString() : null, to: to.toISOString() },
    kpis: {
      totalExpenses, operatingExpenses, vendorExpenses, transactionCount, averageExpense,
      topCategory: categoryBreakdown[0] || null, topPayee: topPayees[0] || null,
      glTotalExpense, prevTotalExpenses, changePct: pctChange(totalExpenses, prevTotalExpenses),
    },
    monthlyTrend, categoryBreakdown, modeBreakdown, topPayees,
    glAccounts: expenseAccounts
      .map((acc) => {
        const s = glTotals.get(acc.id) || { debit: 0, credit: 0, entryCount: 0 };
        const net = round2(s.debit - s.credit);
        return { id: acc.id, code: acc.code, name: acc.accountName, type: acc.type, debit: round2(s.debit), credit: round2(s.credit), net, entryCount: s.entryCount, sharePct: sharePct(Math.max(0, net), glTotalExpense) };
      })
      .sort((a, b) => b.net - a.net),
    filterOptions: {
      categories: Array.from(categoriesSet).sort((a, b) => a.localeCompare(b)),
      modes: Array.from(modesSet).sort((a, b) => a.localeCompare(b)),
    },
    transactions,
    totalTransactions: mappedTransactions.length,
    page: parsedLimit !== null ? parsedPage : 1,
    limit: parsedLimit ?? mappedTransactions.length,
  };
}
