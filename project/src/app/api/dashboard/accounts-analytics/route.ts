import { prisma } from "@/lib/prisma";
import { createHandler, ok } from "@/lib/api/handler";
import { orgWhere } from "@/lib/core/tenant";
import { money, round2 } from "@/lib/core/format";
import { computeMonthlyPartyNetsUsingVoucherDates } from "@/lib/accounts/dashboardVoucherBalances";

type RangeKey = "1m" | "3m" | "6m" | "1y" | "5y" | "max" | "custom";
type TrendSlice = { label: string; startInclusive: Date; endExclusive: Date };

const MONTHS_BACK: Record<string, number> = { "1m": 0, "3m": 2, "6m": 5, "1y": 11, "5y": 59 };
const ANALYTICS_CACHE_TTL_MS = 30_000;
const MAX_CACHE_ENTRIES = 200;
const analyticsCache = new Map<string, { data: Record<string, unknown>; expiresAt: number }>();

function pruneCache(now: number) {
  if (analyticsCache.size < MAX_CACHE_ENTRIES) return;
  for (const [k, v] of analyticsCache) {
    if (v.expiresAt <= now) analyticsCache.delete(k);
  }
  if (analyticsCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = analyticsCache.keys().next().value;
    if (oldestKey !== undefined) analyticsCache.delete(oldestKey);
  }
}

const formatPointLabel = (d: Date, includeDay: boolean): string =>
  d.toLocaleDateString("en-US", includeDay ? { month: "short", day: "numeric" } : { month: "short", year: "2-digit" });

async function resolveRange(
  organizationId: number,
  rangeKey: RangeKey,
  fromParam: string | null,
  toParam: string | null
): Promise<{ from: Date; to: Date }> {
  const now = new Date();
  const to = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
  const defaultFrom = () => new Date(now.getFullYear(), now.getMonth() - 11, 1, 0, 0, 0, 0);

  if (rangeKey === "custom") {
    const pFrom = fromParam ? new Date(fromParam) : null;
    const pTo = toParam ? new Date(toParam) : null;
    if (pFrom && pTo && !Number.isNaN(pFrom.getTime()) && !Number.isNaN(pTo.getTime())) {
      return { from: pFrom, to: pTo };
    }
    return { from: defaultFrom(), to };
  }

  if (rangeKey === "max") {
    const [je, pay, inv] = await Promise.all([
      prisma.journalEntry.findFirst({ where: { organizationId }, orderBy: { date: "asc" }, select: { date: true } }),
      prisma.payment.findFirst({ where: { organizationId }, orderBy: { date: "asc" }, select: { date: true } }),
      prisma.invoice.findFirst({ where: { organizationId }, orderBy: { invoiceDate: "asc" }, select: { invoiceDate: true } }),
    ]);
    const dates = [je?.date, pay?.date, inv?.invoiceDate].filter((d): d is Date => Boolean(d));
    if (dates.length > 0) {
      const min = dates.reduce((a, b) => (a < b ? a : b));
      return { from: new Date(min.getFullYear(), min.getMonth(), min.getDate(), 0, 0, 0, 0), to };
    }
    return { from: defaultFrom(), to };
  }

  const back = MONTHS_BACK[rangeKey] ?? 11;
  return { from: new Date(now.getFullYear(), now.getMonth() - back, 1, 0, 0, 0, 0), to };
}

function buildTrendSlices(from: Date, to: Date, rangeKey: RangeKey): { slices: TrendSlice[]; isDaily: boolean } {
  const diffDays = Math.max(1, Math.ceil((to.getTime() - from.getTime()) / 86_400_000));
  const slices: TrendSlice[] = [];

  if (rangeKey === "1m" || diffDays <= 45) {
    const cursor = new Date(from.getFullYear(), from.getMonth(), from.getDate(), 0, 0, 0, 0);
    const endDay = new Date(to.getFullYear(), to.getMonth(), to.getDate(), 0, 0, 0, 0);
    while (cursor <= endDay) {
      const start = new Date(cursor);
      const end = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() + 1, 0, 0, 0, 0);
      slices.push({ label: formatPointLabel(start, true), startInclusive: start, endExclusive: end });
      cursor.setDate(cursor.getDate() + 1);
    }
    if (slices.length === 0) {
      slices.push({ label: formatPointLabel(to, true), startInclusive: from, endExclusive: new Date(to.getFullYear(), to.getMonth(), to.getDate() + 1) });
    }
    return { slices, isDaily: true };
  }

  const totalMonths = (to.getFullYear() - from.getFullYear()) * 12 + (to.getMonth() - from.getMonth()) + 1;
  const step = totalMonths <= 24 ? 1 : totalMonths <= 60 ? 3 : 6;
  const cursor = new Date(Date.UTC(from.getFullYear(), from.getMonth(), 1));
  const endMonth = new Date(Date.UTC(to.getFullYear(), to.getMonth(), 1));

  while (cursor <= endMonth) {
    const start = new Date(cursor);
    const next = new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth() + step, 1));
    const labelDate = new Date(Date.UTC(next.getUTCFullYear(), next.getUTCMonth() - 1, 1));
    const clamped = labelDate < from ? from : labelDate > to ? to : labelDate;
    slices.push({ label: formatPointLabel(clamped, false), startInclusive: start, endExclusive: next });
    cursor.setUTCMonth(cursor.getUTCMonth() + step);
  }
  return { slices, isDaily: false };
}

function binaryFindSlice(starts: number[], ends: number[], t: number): number {
  let lo = 0;
  let hi = starts.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (t < starts[mid]) hi = mid - 1;
    else if (t >= ends[mid]) lo = mid + 1;
    else return mid;
  }
  return -1;
}

export const GET = createHandler(
  { permission: "view_revenue", errorMessage: "Failed to load accounts analytics" },
  async ({ session, searchParams }) => {
    const orgId = session.organizationId;
    const rangeKey = (searchParams.get("range") || "1y").toLowerCase() as RangeKey;
    const fromParam = searchParams.get("fromDate");
    const toParam = searchParams.get("toDate");
    const fresh = searchParams.get("fresh") === "true";
    const cacheKey = `${orgId}:${rangeKey}:${fromParam || ""}:${toParam || ""}`;
    const now = Date.now();

    if (!fresh) {
      const cached = analyticsCache.get(cacheKey);
      if (cached && cached.expiresAt > now) {
        return ok(cached.data);
      }
    }

    const { from, to } = await resolveRange(orgId, rangeKey, fromParam, toParam);
    const { slices, isDaily } = buildTrendSlices(from, to, rangeKey);
    const windowStart = slices[0]?.startInclusive ?? from;
    const sliceStarts = slices.map((s) => s.startInclusive.getTime());
    const sliceEnds = slices.map((s) => s.endExclusive.getTime());

    const stats = slices.map(() => ({ revenue: 0, expenses: 0, cashInflow: 0, cashOutflow: 0 }));
    const totalsByExpense = new Map<string, number>();

    let voucherNets: Awaited<ReturnType<typeof computeMonthlyPartyNetsUsingVoucherDates>>;

    if (!isDaily) {
      // Monthly UTC slices align cleanly with MySQL YEAR()/MONTH() on UTC-stored DateTimes.
      const [vNets, jeAggRows, payAggRows] = await Promise.all([
        computeMonthlyPartyNetsUsingVoucherDates(prisma, orgId, slices.map((s) => s.endExclusive)),
        prisma.$queryRaw<
          Array<{
            accountName: string;
            category: string;
            yr: number;
            mo: number;
            debit: unknown;
            credit: unknown;
            expenseInRange: unknown;
          }>
        >`
          SELECT
            a.accountName AS accountName,
            a.category AS category,
            YEAR(je.date) AS yr,
            MONTH(je.date) AS mo,
            COALESCE(SUM(l.debitAmount), 0) AS debit,
            COALESCE(SUM(l.creditAmount), 0) AS credit,
            COALESCE(SUM(CASE WHEN je.date >= ${from} AND je.date <= ${to} THEN l.debitAmount - l.creditAmount ELSE 0 END), 0) AS expenseInRange
          FROM JournalEntryLine l
          INNER JOIN JournalEntry je ON je.id = l.journalEntryId
          INNER JOIN ChartOfAccount a ON a.id = l.accountId
          WHERE je.organizationId = ${orgId}
            AND je.date >= ${windowStart}
            AND je.date <= ${to}
            AND a.category IN ('Revenue', 'Expense')
            AND a.isActive = 1
          GROUP BY l.accountId, a.accountName, a.category, yr, mo
        `,
        prisma.$queryRaw<
          Array<{
            transactionType: string;
            yr: number;
            mo: number;
            total: unknown;
          }>
        >`
          SELECT
            p.transactionType AS transactionType,
            YEAR(p.date) AS yr,
            MONTH(p.date) AS mo,
            COALESCE(SUM(p.amount), 0) AS total
          FROM Payment p
          WHERE p.organizationId = ${orgId}
            AND p.date >= ${windowStart}
            AND p.date <= ${to}
            AND p.transactionType IN ('INCOME', 'EXPENSE')
          GROUP BY p.transactionType, yr, mo
        `,
      ]);
      voucherNets = vNets;

      for (const row of jeAggRows) {
        const midMonthUtc = Date.UTC(Number(row.yr), Number(row.mo) - 1, 15);
        const idx = binaryFindSlice(sliceStarts, sliceEnds, midMonthUtc);
        const debit = money(row.debit);
        const credit = money(row.credit);
        if (row.category === "Revenue") {
          if (idx >= 0) stats[idx].revenue += credit - debit;
        } else if (row.category === "Expense") {
          if (idx >= 0) stats[idx].expenses += debit - credit;
          const inRange = money(row.expenseInRange);
          if (inRange !== 0) {
            totalsByExpense.set(row.accountName, (totalsByExpense.get(row.accountName) || 0) + inRange);
          }
        }
      }

      for (const row of payAggRows) {
        const midMonthUtc = Date.UTC(Number(row.yr), Number(row.mo) - 1, 15);
        const idx = binaryFindSlice(sliceStarts, sliceEnds, midMonthUtc);
        if (idx < 0) continue;
        const amt = money(row.total);
        if (row.transactionType === "INCOME") stats[idx].cashInflow += amt;
        else if (row.transactionType === "EXPENSE") stats[idx].cashOutflow += amt;
      }
    } else {
      const [vNets, accounts, journalLines, payments] = await Promise.all([
        computeMonthlyPartyNetsUsingVoucherDates(prisma, orgId, slices.map((s) => s.endExclusive)),
        prisma.chartOfAccount.findMany({
          where: orgWhere(session, { category: { in: ["Revenue", "Expense"] }, isActive: true }),
          select: { id: true, accountName: true, category: true },
        }),
        prisma.journalEntryLine.findMany({
          where: {
            journalEntry: { ...orgWhere(session), date: { gte: windowStart, lte: to } },
            account: { category: { in: ["Revenue", "Expense"] }, isActive: true },
          },
          select: { accountId: true, debitAmount: true, creditAmount: true, journalEntry: { select: { date: true } } },
        }),
        prisma.payment.findMany({
          where: orgWhere(session, { date: { gte: windowStart, lte: to }, transactionType: { in: ["INCOME", "EXPENSE"] } }),
          select: { date: true, transactionType: true, amount: true },
        }),
      ]);
      voucherNets = vNets;

      const accountMap = new Map(accounts.map((a) => [a.id, a]));
      const fromMs = from.getTime();
      const toMs = to.getTime();

      for (const line of journalLines) {
        const acc = accountMap.get(line.accountId);
        if (!acc) continue;
        const entryMs = line.journalEntry.date.getTime();
        const debit = money(line.debitAmount);
        const credit = money(line.creditAmount);
        const idx = binaryFindSlice(sliceStarts, sliceEnds, entryMs);

        if (acc.category === "Revenue") {
          if (idx >= 0) stats[idx].revenue += credit - debit;
        } else if (acc.category === "Expense") {
          const net = debit - credit;
          if (idx >= 0) stats[idx].expenses += net;
          if (entryMs >= fromMs && entryMs <= toMs) {
            totalsByExpense.set(acc.accountName, (totalsByExpense.get(acc.accountName) || 0) + net);
          }
        }
      }

      for (const p of payments) {
        const idx = binaryFindSlice(sliceStarts, sliceEnds, p.date.getTime());
        if (idx < 0) continue;
        const amt = money(p.amount);
        if (p.transactionType === "INCOME") stats[idx].cashInflow += amt;
        else if (p.transactionType === "EXPENSE") stats[idx].cashOutflow += amt;
      }
    }

    const monthlyAccountsData = slices.map((slice, idx) => {
      const net = voucherNets[idx];
      const revenue = round2(stats[idx].revenue);
      const expenses = round2(stats[idx].expenses);
      return {
        month: slice.label,
        receivable: round2(money(net?.receivableGross)),
        payable: round2(money(net?.payableGross)),
        revenue,
        expenses,
        netProfit: round2(revenue - expenses),
        cashInflow: round2(stats[idx].cashInflow),
        cashOutflow: round2(stats[idx].cashOutflow),
      };
    });

    const expenseBreakdown = Array.from(totalsByExpense.entries())
      .map(([name, amount]) => ({ name, amount: round2(amount) }))
      .filter((item) => item.amount > 0)
      .sort((a, b) => b.amount - a.amount);

    const payload = {
      rangeKey,
      range: { from: from.toISOString(), to: to.toISOString() },
      monthlyAccountsData,
      expenseBreakdown,
      totalExpenses: round2(expenseBreakdown.reduce((sum, item) => sum + item.amount, 0)),
    };

    pruneCache(Date.now());
    analyticsCache.set(cacheKey, { data: payload, expiresAt: Date.now() + ANALYTICS_CACHE_TTL_MS });

    return ok(payload);
  }
);
