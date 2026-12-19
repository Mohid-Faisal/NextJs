import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/auth/requirePermission";
import { orgWhere } from "@/lib/tenant/prismaScope";
import { money } from "@/lib/money";
import { computeMonthlyPartyNetsUsingVoucherDates } from "@/lib/accounts/dashboardVoucherBalances";

type RangeKey = "1m" | "3m" | "ytd" | "1y" | "5y" | "10y" | "max" | "custom";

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
      from = new Date(now.getFullYear(), now.getMonth() - 1, now.getDate(), 0, 0, 0, 0);
      break;
    case "3m":
      from = new Date(now.getFullYear(), now.getMonth() - 3, now.getDate(), 0, 0, 0, 0);
      break;
    case "ytd":
      from = new Date(now.getFullYear(), 0, 1, 0, 0, 0, 0);
      break;
    case "5y":
      from = new Date(now.getFullYear() - 5, now.getMonth(), now.getDate(), 0, 0, 0, 0);
      break;
    case "10y":
      from = new Date(now.getFullYear() - 10, now.getMonth(), now.getDate(), 0, 0, 0, 0);
      break;
    case "max": {
      const earliest = await prisma.journalEntry.findFirst({
        where: { organizationId },
        orderBy: { date: "asc" },
        select: { date: true },
      });
      from = earliest?.date
        ? new Date(
            earliest.date.getFullYear(),
            earliest.date.getMonth(),
            earliest.date.getDate(),
            0,
            0,
            0,
            0
          )
        : new Date(now.getFullYear() - 1, now.getMonth(), now.getDate(), 0, 0, 0, 0);
      break;
    }
    case "custom": {
      const pFrom = fromParam ? new Date(fromParam) : null;
      const pTo = toParam ? new Date(toParam) : null;
      if (pFrom && pTo && !isNaN(pFrom.getTime()) && !isNaN(pTo.getTime())) {
        return { from: pFrom, to: pTo };
      }
      from = new Date(now.getFullYear() - 1, now.getMonth(), now.getDate(), 0, 0, 0, 0);
      break;
    }
    case "1y":
    default:
      from = new Date(now.getFullYear() - 1, now.getMonth(), now.getDate(), 0, 0, 0, 0);
      break;
  }

  return { from, to };
}

function buildTrendSlices(
  from: Date,
  to: Date,
  rangeKey: RangeKey
): Array<{ label: string; endExclusive: Date }> {
  const diffDays = Math.max(
    1,
    Math.ceil((to.getTime() - from.getTime()) / (1000 * 60 * 60 * 24))
  );

  // Weekly slices for <= 45 days (e.g. 1m or short custom)
  if (rangeKey === "1m" || diffDays <= 45) {
    const slices: Array<{ label: string; endExclusive: Date }> = [];
    const stepDays = Math.max(1, Math.ceil(diffDays / 6));
    const cursor = new Date(from);
    while (cursor < to) {
      const next = new Date(cursor);
      next.setDate(next.getDate() + stepDays);
      const pointDate = next > to ? new Date(to) : next;
      const endExclusive = new Date(
        pointDate.getFullYear(),
        pointDate.getMonth(),
        pointDate.getDate() + 1
      );
      slices.push({ label: formatPointLabel(pointDate, true), endExclusive });
      cursor.setDate(cursor.getDate() + stepDays);
    }
    if (slices.length === 0) {
      slices.push({
        label: formatPointLabel(to, true),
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
    totalMonths <= 14 ? 1 : totalMonths <= 36 ? 3 : totalMonths <= 72 ? 6 : 12;

  const slices: Array<{ label: string; endExclusive: Date }> = [];
  const cursor = new Date(Date.UTC(from.getFullYear(), from.getMonth(), 1));
  const endMonth = new Date(Date.UTC(to.getFullYear(), to.getMonth(), 1));

  while (cursor <= endMonth) {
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

    const [voucherNets, expenseAccounts, expenseLines] = await Promise.all([
      computeMonthlyPartyNetsUsingVoucherDates(
        prisma,
        session.organizationId,
        slices.map((s) => s.endExclusive)
      ),
      prisma.chartOfAccount.findMany({
        where: orgWhere(session, { category: "Expense", isActive: true }),
        select: { id: true, accountName: true },
      }),
      prisma.journalEntryLine.findMany({
        where: {
          journalEntry: {
            ...orgWhere(session),
            date: { gte: from, lte: to },
          },
          account: {
            category: "Expense",
            isActive: true,
          },
        },
        select: {
          accountId: true,
          debitAmount: true,
          creditAmount: true,
        },
      }),
    ]);

    const monthlyAccountsData = slices.map((slice, idx) => {
      const net = voucherNets[idx] || { customerNet: 0, vendorNet: 0 };
      const cNet = money(net.customerNet);
      const vNet = money(net.vendorNet);
      return {
        month: slice.label,
        receivable: round2(Math.abs(Math.min(cNet, 0))),
        payable: round2(Math.max(vNet, 0)),
      };
    });

    const expenseNameById = new Map(
      expenseAccounts.map((a) => [a.id, a.accountName])
    );
    const totalsByExpense = new Map<string, number>();

    for (const line of expenseLines) {
      const name = expenseNameById.get(line.accountId);
      if (!name) continue;
      const net = money(line.debitAmount) - money(line.creditAmount);
      totalsByExpense.set(name, (totalsByExpense.get(name) || 0) + net);
    }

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
      expenseBreakdown: expenseBreakdown.slice(0, 7),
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
