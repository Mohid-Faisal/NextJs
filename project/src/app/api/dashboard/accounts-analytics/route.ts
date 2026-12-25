import { prisma } from "@/lib/prisma";
import { createHandler, ok } from "@/lib/api/handler";
import { orgWhere } from "@/lib/core/tenant";
import { money, round2 } from "@/lib/core/format";
import { computeMonthlyPartyNetsUsingVoucherDates } from "@/lib/accounts/dashboardVoucherBalances";

type RangeKey = "1m" | "3m" | "6m" | "1y" | "5y" | "max" | "custom";
type TrendSlice = { label: string; startInclusive: Date; endExclusive: Date };

const MONTHS_BACK: Record<string, number> = { "1m": 0, "3m": 2, "6m": 5, "1y": 11, "5y": 59 };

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

function buildTrendSlices(from: Date, to: Date, rangeKey: RangeKey): TrendSlice[] {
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
    return slices;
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
  return slices;
}

export const GET = createHandler(
  { permission: "view_revenue", errorMessage: "Failed to load accounts analytics" },
  async ({ session, searchParams }) => {
    const rangeKey = (searchParams.get("range") || "1y").toLowerCase() as RangeKey;
    const { from, to } = await resolveRange(session.organizationId, rangeKey, searchParams.get("fromDate"), searchParams.get("toDate"));
    const slices = buildTrendSlices(from, to, rangeKey);
    const windowStart = slices[0]?.startInclusive ?? from;

    const [voucherNets, accounts, journalLines, payments] = await Promise.all([
      computeMonthlyPartyNetsUsingVoucherDates(prisma, session.organizationId, slices.map((s) => s.endExclusive)),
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
        where: orgWhere(session, { date: { gte: windowStart, lte: to } }),
        select: { date: true, transactionType: true, amount: true },
      }),
    ]);

    const accountMap = new Map(accounts.map((a) => [a.id, a]));
    const totalsByExpense = new Map<string, number>();
    const stats = slices.map(() => ({ revenue: 0, expenses: 0, cashInflow: 0, cashOutflow: 0 }));

    const findSlice = (d: Date): number => {
      const t = d.getTime();
      return slices.findIndex((s) => t >= s.startInclusive.getTime() && t < s.endExclusive.getTime());
    };

    for (const line of journalLines) {
      const acc = accountMap.get(line.accountId);
      if (!acc) continue;
      const entryDate = new Date(line.journalEntry.date);
      const debit = money(line.debitAmount);
      const credit = money(line.creditAmount);
      const idx = findSlice(entryDate);

      if (acc.category === "Revenue") {
        if (idx >= 0) stats[idx].revenue += credit - debit;
      } else if (acc.category === "Expense") {
        const net = debit - credit;
        if (idx >= 0) stats[idx].expenses += net;
        if (entryDate >= from && entryDate <= to) {
          totalsByExpense.set(acc.accountName, (totalsByExpense.get(acc.accountName) || 0) + net);
        }
      }
    }

    for (const p of payments) {
      const idx = findSlice(new Date(p.date));
      if (idx < 0) continue;
      const amt = money(p.amount);
      if (p.transactionType === "INCOME") stats[idx].cashInflow += amt;
      else if (p.transactionType === "EXPENSE") stats[idx].cashOutflow += amt;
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

    return ok({
      rangeKey,
      range: { from: from.toISOString(), to: to.toISOString() },
      monthlyAccountsData,
      expenseBreakdown,
      totalExpenses: round2(expenseBreakdown.reduce((sum, item) => sum + item.amount, 0)),
    });
  }
);
