import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/auth/requirePermission";
import { orgWhere } from "@/lib/tenant/prismaScope";
import { money } from "@/lib/money";
import { computeMonthlyPartyNetsUsingVoucherDates } from "@/lib/accounts/dashboardVoucherBalances";

type RangeKey = "1m" | "3m" | "6m" | "1y" | "5y" | "max" | "custom";

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

function formatPointLabel(d: Date, includeDay: boolean): string {
  if (includeDay) {
    return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  }
  return d.toLocaleDateString("en-US", { month: "short", year: "2-digit" });
}

async function resolveRange(
  organizationId: number,
  rangeKey: RangeKey,
  fromParam: string | null,
  toParam: string | null
): Promise<{ from: Date; to: Date }> {
  const now = new Date();
  const to = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    23,
    59,
    59,
    999
  );

  let from: Date;

  switch (rangeKey) {
    case "1m":
      // Current month (MTD): 1st of current month through today
      from = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
      break;
    case "3m":
      // Current month + previous 2 months starting from 1st
      from = new Date(now.getFullYear(), now.getMonth() - 2, 1, 0, 0, 0, 0);
      break;
    case "6m":
      // Current month + previous 5 months starting from 1st
      from = new Date(now.getFullYear(), now.getMonth() - 5, 1, 0, 0, 0, 0);
      break;
    case "5y":
      // Current month + previous 59 months (60 calendar months) starting from 1st
      from = new Date(now.getFullYear(), now.getMonth() - 59, 1, 0, 0, 0, 0);
      break;
    case "max": {
      const [earliestJe, earliestPay, earliestInv] = await Promise.all([
        prisma.journalEntry.findFirst({
          where: { organizationId },
          orderBy: { date: "asc" },
          select: { date: true },
        }),
        prisma.payment.findFirst({
          where: { organizationId },
          orderBy: { date: "asc" },
          select: { date: true },
        }),
        prisma.invoice.findFirst({
          where: { organizationId },
          orderBy: { invoiceDate: "asc" },
          select: { invoiceDate: true },
        }),
      ]);
      const candidates = [
        earliestJe?.date,
        earliestPay?.date,
        earliestInv?.invoiceDate,
      ].filter((d): d is Date => Boolean(d));
      if (candidates.length > 0) {
        const minDate = candidates.reduce((a, b) => (a < b ? a : b));
        from = new Date(
          minDate.getFullYear(),
          minDate.getMonth(),
          minDate.getDate(),
          0,
          0,
          0,
          0
        );
      } else {
        from = new Date(now.getFullYear(), now.getMonth() - 11, 1, 0, 0, 0, 0);
      }
      break;
    }
    case "custom": {
      const pFrom = fromParam ? new Date(fromParam) : null;
      const pTo = toParam ? new Date(toParam) : null;
      if (pFrom && pTo && !isNaN(pFrom.getTime()) && !isNaN(pTo.getTime())) {
        return { from: pFrom, to: pTo };
      }
      from = new Date(now.getFullYear(), now.getMonth() - 11, 1, 0, 0, 0, 0);
      break;
    }
    case "1y":
    default:
      // Current month + previous 11 months (12 calendar months) starting from 1st
      from = new Date(now.getFullYear(), now.getMonth() - 11, 1, 0, 0, 0, 0);
      break;
  }

  return { from, to };
}

function buildTrendSlices(
  from: Date,
  to: Date,
  rangeKey: RangeKey
): Array<{ label: string; startInclusive: Date; endExclusive: Date }> {
  const diffDays = Math.max(
    1,
    Math.ceil((to.getTime() - from.getTime()) / (1000 * 60 * 60 * 24))
  );

  // Daily slices for <= 45 days (e.g. 1m or short custom) — show every calendar day
  if (rangeKey === "1m" || diffDays <= 45) {
    const slices: Array<{ label: string; startInclusive: Date; endExclusive: Date }> = [];
    const cursor = new Date(from.getFullYear(), from.getMonth(), from.getDate(), 0, 0, 0, 0);
    const endDay = new Date(to.getFullYear(), to.getMonth(), to.getDate(), 0, 0, 0, 0);
    while (cursor <= endDay) {
      const sliceStart = new Date(cursor);
      const endExclusive = new Date(
        cursor.getFullYear(),
        cursor.getMonth(),
        cursor.getDate() + 1,
        0,
        0,
        0,
        0
      );
      slices.push({
        label: formatPointLabel(sliceStart, true),
        startInclusive: sliceStart,
        endExclusive,
      });
      cursor.setDate(cursor.getDate() + 1);
    }
    if (slices.length === 0) {
      slices.push({
        label: formatPointLabel(to, true),
        startInclusive: from,
        endExclusive: new Date(to.getFullYear(), to.getMonth(), to.getDate() + 1),
      });
    }
    return slices;
  }

  // Monthly / multi-month slices
  const totalMonths =
    (to.getFullYear() - from.getFullYear()) * 12 +
    (to.getMonth() - from.getMonth()) +
    1;
  const stepMonths =
    totalMonths <= 24 ? 1 : totalMonths <= 60 ? 3 : 6;

  const slices: Array<{ label: string; startInclusive: Date; endExclusive: Date }> = [];
  const cursor = new Date(Date.UTC(from.getFullYear(), from.getMonth(), 1));
  const endMonth = new Date(Date.UTC(to.getFullYear(), to.getMonth(), 1));

  while (cursor <= endMonth) {
    const sliceStart = new Date(cursor);
    const nextMonth = new Date(
      Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth() + stepMonths, 1)
    );
    const labelDate = new Date(
      Date.UTC(
        nextMonth.getUTCFullYear(),
        nextMonth.getUTCMonth() - 1,
        1
      )
    );
    const clampedLabelDate = labelDate < from ? from : labelDate > to ? to : labelDate;
    slices.push({
      label: formatPointLabel(clampedLabelDate, false),
      startInclusive: sliceStart,
      endExclusive: nextMonth,
    });
    cursor.setUTCMonth(cursor.getUTCMonth() + stepMonths);
  }

  return slices;
}

export async function GET(request: NextRequest) {
  const auth = await requirePermission(request, "view_revenue");
  if (auth.error) return auth.error;
  const session = auth.session;

  try {
    const url = new URL(request.url);
    const rangeKey = (url.searchParams.get("range") || "1y").toLowerCase() as RangeKey;
    const fromParam = url.searchParams.get("fromDate");
    const toParam = url.searchParams.get("toDate");

    const { from, to } = await resolveRange(
      session.organizationId,
      rangeKey,
      fromParam,
      toParam
    );
    const slices = buildTrendSlices(from, to, rangeKey);

    const [voucherNets, accounts, journalLines, payments] = await Promise.all([
      computeMonthlyPartyNetsUsingVoucherDates(
        prisma,
        session.organizationId,
        slices.map((s) => s.endExclusive)
      ),
      prisma.chartOfAccount.findMany({
        where: orgWhere(session, {
          category: { in: ["Revenue", "Expense"] },
          isActive: true,
        }),
        select: { id: true, accountName: true, category: true },
      }),
      prisma.journalEntryLine.findMany({
        where: {
          journalEntry: {
            ...orgWhere(session),
            date: { gte: slices[0]?.startInclusive ?? from, lte: to },
          },
          account: {
            category: { in: ["Revenue", "Expense"] },
            isActive: true,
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
        where: orgWhere(session, {
          date: { gte: slices[0]?.startInclusive ?? from, lte: to },
        }),
        select: {
          date: true,
          transactionType: true,
          amount: true,
        },
      }),
    ]);

    const accountMap = new Map(accounts.map((a) => [a.id, a]));
    const totalsByExpense = new Map<string, number>();

    const sliceStats = slices.map(() => ({
      revenue: 0,
      expenses: 0,
      cashInflow: 0,
      cashOutflow: 0,
    }));

    const findSliceIdx = (d: Date): number => {
      const t = d.getTime();
      for (let i = 0; i < slices.length; i++) {
        if (t >= slices[i].startInclusive.getTime() && t < slices[i].endExclusive.getTime()) {
          return i;
        }
      }
      return -1;
    };

    for (const line of journalLines) {
      const acc = accountMap.get(line.accountId);
      if (!acc) continue;
      const entryDate = new Date(line.journalEntry.date);
      const debit = money(line.debitAmount);
      const credit = money(line.creditAmount);
      const idx = findSliceIdx(entryDate);

      if (acc.category === "Revenue") {
        if (idx >= 0) sliceStats[idx].revenue += credit - debit;
      } else if (acc.category === "Expense") {
        const net = debit - credit;
        if (idx >= 0) sliceStats[idx].expenses += net;
        if (entryDate >= from && entryDate <= to) {
          totalsByExpense.set(
            acc.accountName,
            (totalsByExpense.get(acc.accountName) || 0) + net
          );
        }
      }
    }

    for (const p of payments) {
      const pDate = new Date(p.date);
      const idx = findSliceIdx(pDate);
      if (idx < 0) continue;
      const amt = money(p.amount);
      if (p.transactionType === "INCOME") sliceStats[idx].cashInflow += amt;
      else if (p.transactionType === "EXPENSE") sliceStats[idx].cashOutflow += amt;
    }

    const monthlyAccountsData = slices.map((slice, idx) => {
      const net = voucherNets[idx] || { customerNet: 0, vendorNet: 0 };
      const cNet = money(net.customerNet);
      const vNet = money(net.vendorNet);
      const rev = round2(sliceStats[idx].revenue);
      const exp = round2(sliceStats[idx].expenses);
      return {
        month: slice.label,
        receivable: round2(Math.abs(Math.min(cNet, 0))),
        payable: round2(Math.max(vNet, 0)),
        revenue: rev,
        expenses: exp,
        netProfit: round2(rev - exp),
        cashInflow: round2(sliceStats[idx].cashInflow),
        cashOutflow: round2(sliceStats[idx].cashOutflow),
      };
    });

    const expenseBreakdown = Array.from(totalsByExpense.entries())
      .map(([name, amount]) => ({ name, amount: round2(amount) }))
      .filter((item) => item.amount > 0)
      .sort((a, b) => b.amount - a.amount);

    const totalExpenses = round2(
      expenseBreakdown.reduce((sum, item) => sum + item.amount, 0)
    );

    return NextResponse.json({
      rangeKey,
      range: {
        from: from.toISOString(),
        to: to.toISOString(),
      },
      monthlyAccountsData,
      expenseBreakdown,
      totalExpenses,
    });
  } catch (error) {
    console.error("Dashboard accounts analytics error:", error);
    return NextResponse.json(
      { error: "Failed to load accounts analytics" },
      { status: 500 }
    );
  }
}
