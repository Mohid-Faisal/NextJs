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
  const auth = await requirePermission(request, "view_revenue");
  if (auth.error) return auth.error;
  const session = auth.session;

  try {
    const { searchParams } = new URL(request.url);
    const periodParam = (searchParams.get("period") || "all") as PeriodKey;
    const period: PeriodKey = [
      "month",
      "last3month",
      "last6month",
      "last12month",
      "financialyear",
      "custom",
      "all",
    ].includes(periodParam)
      ? periodParam
      : "all";

    const fromDateParam = searchParams.get("fromDate");
    const toDateParam = searchParams.get("toDate");
    const scopeParam = (searchParams.get("scope") || "all").toLowerCase();
    const categoryParam = (searchParams.get("category") || "all").trim();
    const modeParam = (searchParams.get("mode") || "all").trim();
    const searchParam = (searchParams.get("search") || "").trim().toLowerCase();

    const { from, to, prevFrom, prevTo } = resolveDateRange(
      period,
      fromDateParam,
      toDateParam
    );

    const dateFilter = from ? { gte: from, lte: to } : { lte: to };
    const prevDateFilter =
      prevFrom && prevTo ? { gte: prevFrom, lte: prevTo } : null;

    const expenseWhere: Record<string, any> = {
      transactionType: "EXPENSE",
      date: dateFilter,
    };

    const [periodPayments, prevPeriodPayments, expenseAccounts, glLines] =
      await Promise.all([
        prisma.payment.findMany({
          where: orgWhere(session, expenseWhere),
          orderBy: { date: "desc" },
          select: {
            id: true,
            category: true,
            date: true,
            amount: true,
            fromPartyType: true,
            fromCustomer: true,
            toPartyType: true,
            toVendorId: true,
            toVendor: true,
            mode: true,
            reference: true,
            invoice: true,
            description: true,
          },
        }),
        prevDateFilter
          ? prisma.payment.findMany({
              where: orgWhere(session, {
                transactionType: "EXPENSE",
                date: prevDateFilter,
              }),
              select: {
                amount: true,
                toPartyType: true,
                category: true,
                mode: true,
              },
            })
          : Promise.resolve([]),
        prisma.chartOfAccount.findMany({
          where: orgWhere(session, { category: "Expense" }),
          orderBy: { code: "asc" },
          select: {
            id: true,
            code: true,
            accountName: true,
            type: true,
          },
        }),
        prisma.journalEntryLine.findMany({
          where: {
            account: {
              ...orgWhere(session),
              category: "Expense",
            },
            journalEntry: {
              ...orgWhere(session),
              date: dateFilter,
            },
          },
          select: {
            accountId: true,
            debitAmount: true,
            creditAmount: true,
            journalEntry: {
              select: { date: true },
            },
          },
        }),
      ]);

    // Build filter options from all period expense payments before sub-filtering
    const categoriesSet = new Set<string>();
    const modesSet = new Set<string>();
    for (const p of periodPayments) {
      categoriesSet.add(p.category?.trim() || "Uncategorized");
      modesSet.add(p.mode || "OTHER");
    }

    const matchesScopeAndFacets = (p: {
      toPartyType: string;
      category?: string | null;
      mode?: string | null;
      toVendor?: string | null;
      fromCustomer?: string | null;
      reference?: string | null;
      invoice?: string | null;
      description?: string | null;
    }) => {
      if (scopeParam === "vendor" && p.toPartyType !== "VENDOR") return false;
      if (scopeParam === "operating" && p.toPartyType === "VENDOR") return false;

      const cat = p.category?.trim() || "Uncategorized";
      if (categoryParam && categoryParam.toLowerCase() !== "all" && cat !== categoryParam) {
        return false;
      }

      const mode = p.mode || "OTHER";
      if (modeParam && modeParam.toLowerCase() !== "all" && mode !== modeParam) {
        return false;
      }

      if (searchParam) {
        const cleanDesc = cleanAllocationDescription(p.description || "").toLowerCase();
        const hay = [
          cat,
          mode,
          p.toVendor || "",
          p.fromCustomer || "",
          p.reference || "",
          p.invoice || "",
          cleanDesc,
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(searchParam)) return false;
      }

      return true;
    };

    const filteredPayments = periodPayments.filter(matchesScopeAndFacets);

    // KPIs & breakdowns from filtered expense payments
    let totalExpenses = 0;
    let operatingExpenses = 0;
    let vendorExpenses = 0;

    const categoryMap = new Map<string, { amount: number; count: number }>();
    const modeMap = new Map<string, { amount: number; count: number }>();
    const payeeMap = new Map<string, { amount: number; count: number; type: string }>();
    const monthMap = new Map<
      string,
      {
        monthKey: string;
        month: string;
        operating: number;
        vendor: number;
        total: number;
        count: number;
      }
    >();

    let earliestDate: Date | null = null;
    let latestDate: Date | null = null;

    for (const p of filteredPayments) {
      const amt = round2(money(p.amount));
      const d = new Date(p.date);
      if (!earliestDate || d < earliestDate) earliestDate = d;
      if (!latestDate || d > latestDate) latestDate = d;

      totalExpenses += amt;
      const isVendor = p.toPartyType === "VENDOR";
      if (isVendor) {
        vendorExpenses += amt;
      } else {
        operatingExpenses += amt;
      }

      const cat = p.category?.trim() || "Uncategorized";
      const catEntry = categoryMap.get(cat) || { amount: 0, count: 0 };
      catEntry.amount += amt;
      catEntry.count += 1;
      categoryMap.set(cat, catEntry);

      const mode = p.mode || "OTHER";
      const modeEntry = modeMap.get(mode) || { amount: 0, count: 0 };
      modeEntry.amount += amt;
      modeEntry.count += 1;
      modeMap.set(mode, modeEntry);

      const payeeName = isVendor
        ? p.toVendor?.trim() || "Unknown Vendor"
        : p.toVendor?.trim() && p.toPartyType !== "US"
        ? p.toVendor.trim()
        : cat;
      const payeeKey = `${isVendor ? "VENDOR" : "DIRECT"}:${payeeName}`;
      const payeeEntry = payeeMap.get(payeeKey) || {
        amount: 0,
        count: 0,
        type: isVendor ? "Vendor" : "Direct",
      };
      payeeEntry.amount += amt;
      payeeEntry.count += 1;
      payeeMap.set(payeeKey, payeeEntry);

      const mk = monthKey(d);
      const mb = monthMap.get(mk) || {
        monthKey: mk,
        month: monthLabel(mk),
        operating: 0,
        vendor: 0,
        total: 0,
        count: 0,
      };
      if (isVendor) mb.vendor += amt;
      else mb.operating += amt;
      mb.total += amt;
      mb.count += 1;
      monthMap.set(mk, mb);
    }

    // Fill continuous monthly series between range start and end (capped to 24 months for "all")
    const monthlyTrend: Array<{
      monthKey: string;
      month: string;
      operating: number;
      vendor: number;
      total: number;
      count: number;
    }> = [];

    if (from || earliestDate) {
      const startRef = from ? new Date(from) : new Date(earliestDate as Date);
      const endRef = from ? new Date(to) : new Date(latestDate || to);
      const maxStart = new Date(endRef.getFullYear(), endRef.getMonth() - 23, 1);
      const cursor = new Date(startRef.getFullYear(), startRef.getMonth(), 1);
      if (cursor < maxStart && !from) {
        cursor.setFullYear(maxStart.getFullYear(), maxStart.getMonth(), 1);
      }
      const endCursor = new Date(endRef.getFullYear(), endRef.getMonth(), 1);

      while (cursor <= endCursor) {
        const mk = monthKey(cursor);
        const existing = monthMap.get(mk);
        monthlyTrend.push({
          monthKey: mk,
          month: monthLabel(mk),
          operating: round2(existing?.operating || 0),
          vendor: round2(existing?.vendor || 0),
          total: round2(existing?.total || 0),
          count: existing?.count || 0,
        });
        cursor.setMonth(cursor.getMonth() + 1);
      }
    }

    totalExpenses = round2(totalExpenses);
    operatingExpenses = round2(operatingExpenses);
    vendorExpenses = round2(vendorExpenses);
    const transactionCount = filteredPayments.length;
    const averageExpense =
      transactionCount > 0 ? round2(totalExpenses / transactionCount) : 0;

    // Previous period comparison (same scope/category/mode filters)
    let prevTotalExpenses: number | null = prevDateFilter ? 0 : null;
    if (prevDateFilter) {
      let pSum = 0;
      for (const p of prevPeriodPayments) {
        if (scopeParam === "vendor" && p.toPartyType !== "VENDOR") continue;
        if (scopeParam === "operating" && p.toPartyType === "VENDOR") continue;
        const cat = p.category?.trim() || "Uncategorized";
        if (categoryParam && categoryParam.toLowerCase() !== "all" && cat !== categoryParam) {
          continue;
        }
        const mode = p.mode || "OTHER";
        if (modeParam && modeParam.toLowerCase() !== "all" && mode !== modeParam) {
          continue;
        }
        pSum += money(p.amount);
      }
      prevTotalExpenses = round2(pSum);
    }

    const categoryBreakdown = Array.from(categoryMap.entries())
      .map(([name, s]) => ({
        name,
        amount: round2(s.amount),
        count: s.count,
        sharePct: totalExpenses > 0 ? round2((s.amount / totalExpenses) * 100) : 0,
      }))
      .sort((a, b) => b.amount - a.amount);

    const modeBreakdown = Array.from(modeMap.entries())
      .map(([mode, s]) => ({
        mode,
        amount: round2(s.amount),
        count: s.count,
        sharePct: totalExpenses > 0 ? round2((s.amount / totalExpenses) * 100) : 0,
      }))
      .sort((a, b) => b.amount - a.amount);

    const topPayees = Array.from(payeeMap.entries())
      .map(([key, s]) => ({
        name: key.slice(key.indexOf(":") + 1),
        type: s.type,
        amount: round2(s.amount),
        count: s.count,
        sharePct: totalExpenses > 0 ? round2((s.amount / totalExpenses) * 100) : 0,
      }))
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 8);

    // GL Expense Accounts aggregation (matches Financial Summary calculation)
    const glTotals = new Map<
      number,
      { debit: number; credit: number; entryCount: number }
    >();
    let glTotalExpense = 0;

    for (const line of glLines) {
      const debit = money(line.debitAmount);
      const credit = money(line.creditAmount);
      const entry = glTotals.get(line.accountId) || {
        debit: 0,
        credit: 0,
        entryCount: 0,
      };
      entry.debit += debit;
      entry.credit += credit;
      entry.entryCount += 1;
      glTotals.set(line.accountId, entry);
      glTotalExpense += debit - credit;
    }
    glTotalExpense = round2(glTotalExpense);

    const glAccounts = expenseAccounts
      .map((acc) => {
        const s = glTotals.get(acc.id) || { debit: 0, credit: 0, entryCount: 0 };
        const net = round2(s.debit - s.credit);
        return {
          id: acc.id,
          code: acc.code,
          name: acc.accountName,
          type: acc.type,
          debit: round2(s.debit),
          credit: round2(s.credit),
          net,
          entryCount: s.entryCount,
          sharePct: glTotalExpense > 0 ? round2((Math.max(0, net) / glTotalExpense) * 100) : 0,
        };
      })
      .sort((a, b) => b.net - a.net);

    const transactions = filteredPayments.map((p) => ({
      id: p.id,
      date: p.date.toISOString(),
      category: p.category?.trim() || "Uncategorized",
      partyType: p.toPartyType,
      payee:
        p.toPartyType === "VENDOR"
          ? p.toVendor?.trim() || "Unknown Vendor"
          : p.toVendor?.trim() && p.toPartyType !== "US"
          ? p.toVendor.trim()
          : p.fromPartyType === "CUSTOMER"
          ? p.fromCustomer?.trim() || "Customer"
          : "Direct Expense",
      toVendorId: p.toVendorId,
      mode: p.mode || "OTHER",
      reference: p.reference || "-",
      invoice: p.invoice || "-",
      description: cleanAllocationDescription(p.description || ""),
      amount: round2(money(p.amount)),
    }));

    return NextResponse.json({
      period,
      range: {
        from: from ? from.toISOString() : null,
        to: to.toISOString(),
      },
      kpis: {
        totalExpenses,
        operatingExpenses,
        vendorExpenses,
        transactionCount,
        averageExpense,
        topCategory: categoryBreakdown[0] || null,
        topPayee: topPayees[0] || null,
        glTotalExpense,
        prevTotalExpenses,
        changePct: pctChange(totalExpenses, prevTotalExpenses),
      },
      monthlyTrend,
      categoryBreakdown,
      modeBreakdown,
      topPayees,
      glAccounts,
      filterOptions: {
        categories: Array.from(categoriesSet).sort((a, b) => a.localeCompare(b)),
        modes: Array.from(modesSet).sort((a, b) => a.localeCompare(b)),
      },
      transactions,
    });
  } catch (error) {
    console.error("Expenses report error:", error);
    return NextResponse.json(
      { error: "Failed to load expenses report" },
      { status: 500 }
    );
  }
}
