import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { createHandler, ok } from "@/lib/api/handler";
import { parseListPaging } from "@/lib/core/format";
import { accountDelta } from "@/components/dashboard/reports/glAccountMath";

export const dynamic = "force-dynamic";

const EXPORT_ALL_CAP = 10000;

type RawSummaryRow = {
  accountId: number | bigint;
  category: string;
  cnt: number | bigint;
  sumDebit: unknown;
  sumCredit: unknown;
  sumAmount: unknown;
};

export const GET = createHandler(
  { permission: "view_revenue", errorMessage: "Failed to fetch account book entries" },
  async ({ session, searchParams }) => {
    const accountIdRaw = searchParams.get("accountId");
    const category = (searchParams.get("category") || "").trim();
    const dateFrom = (searchParams.get("dateFrom") || "").trim();
    const dateTo = (searchParams.get("dateTo") || "").trim();
    const search = (searchParams.get("search") || "").trim();
    const includeSummary = searchParams.get("includeSummary") === "true";
    const rawLimit = searchParams.get("limit")?.toLowerCase();
    const isAllLimit = rawLimit === "all" || rawLimit === "none";
    const { page, take: parsedLimit, skip } = parseListPaging(searchParams, 50);
    const take = isAllLimit ? EXPORT_ALL_CAP : parsedLimit;
    const effectiveSkip = isAllLimit ? 0 : skip;

    const parsedAccountId =
      accountIdRaw && /^\d+$/.test(accountIdRaw.trim()) ? parseInt(accountIdRaw.trim(), 10) : null;
    const hasCategory = Boolean(category && category !== "all-categories");

    const dateFilter =
      dateFrom || dateTo
        ? {
            ...(dateFrom ? { gte: new Date(`${dateFrom}T00:00:00.000Z`) } : {}),
            ...(dateTo ? { lte: new Date(`${dateTo}T23:59:59.999Z`) } : {}),
          }
        : undefined;

    const where: Prisma.JournalEntryLineWhereInput = {
      journalEntry: {
        organizationId: session.organizationId,
        ...(dateFilter ? { date: dateFilter } : {}),
      },
      ...(parsedAccountId && parsedAccountId > 0 ? { accountId: parsedAccountId } : {}),
      ...(hasCategory ? { account: { category, organizationId: session.organizationId } } : {}),
      ...(search
        ? {
            OR: [
              { description: { contains: search } },
              { reference: { contains: search } },
              { journalEntry: { description: { contains: search } } },
              { journalEntry: { reference: { contains: search } } },
              { journalEntry: { entryNumber: { contains: search } } },
              { account: { accountName: { contains: search } } },
              { account: { code: { contains: search } } },
            ],
          }
        : {}),
    };

    const sqlConds: Prisma.Sql[] = [Prisma.sql`j.organizationId = ${session.organizationId}`];
    if (dateFrom) {
      sqlConds.push(Prisma.sql`j.date >= ${new Date(`${dateFrom}T00:00:00.000Z`)}`);
    }
    if (dateTo) {
      sqlConds.push(Prisma.sql`j.date <= ${new Date(`${dateTo}T23:59:59.999Z`)}`);
    }
    if (parsedAccountId && parsedAccountId > 0) {
      sqlConds.push(Prisma.sql`l.accountId = ${parsedAccountId}`);
    }
    if (hasCategory) {
      sqlConds.push(Prisma.sql`c.category = ${category}`);
    }
    if (search) {
      const like = `%${search}%`;
      sqlConds.push(
        Prisma.sql`(l.description LIKE ${like} OR l.reference LIKE ${like} OR j.description LIKE ${like} OR j.reference LIKE ${like} OR j.entryNumber LIKE ${like} OR c.accountName LIKE ${like} OR c.code LIKE ${like})`
      );
    }

    const [total, lines, rawSummaryRows] = await Promise.all([
      prisma.journalEntryLine.count({ where }),
      prisma.journalEntryLine.findMany({
        where,
        select: {
          id: true,
          accountId: true,
          debitAmount: true,
          creditAmount: true,
          description: true,
          reference: true,
          journalEntry: {
            select: {
              id: true,
              entryNumber: true,
              date: true,
              description: true,
              reference: true,
            },
          },
          account: {
            select: {
              id: true,
              code: true,
              accountName: true,
              category: true,
            },
          },
        },
        orderBy: [{ journalEntry: { date: "desc" } }, { id: "desc" }],
        skip: effectiveSkip,
        take,
      }),
      includeSummary
        ? prisma.$queryRaw<RawSummaryRow[]>(Prisma.sql`
            SELECT
              l.accountId AS accountId,
              c.category AS category,
              COUNT(*) AS cnt,
              COALESCE(SUM(l.debitAmount), 0) AS sumDebit,
              COALESCE(SUM(l.creditAmount), 0) AS sumCredit,
              COALESCE(SUM(CASE WHEN l.debitAmount > 0 THEN l.debitAmount ELSE l.creditAmount END), 0) AS sumAmount
            FROM \`JournalEntryLine\` l
            INNER JOIN \`JournalEntry\` j ON j.id = l.journalEntryId
            INNER JOIN \`ChartOfAccount\` c ON c.id = l.accountId
            WHERE ${Prisma.join(sqlConds, " AND ")}
            GROUP BY l.accountId, c.category
          `)
        : Promise.resolve(null),
    ]);

    const payments = lines.map((line) => {
      const debitAmount = Number(line.debitAmount) || 0;
      const creditAmount = Number(line.creditAmount) || 0;
      return {
        id: `${line.journalEntry.id}-${line.id}`,
        date: line.journalEntry.date,
        description: line.description || line.journalEntry.description,
        amount: debitAmount > 0 ? debitAmount : creditAmount,
        reference: line.reference || line.journalEntry.reference,
        transactionType: debitAmount > 0 ? "DEBIT" : "CREDIT",
        category: line.account.category,
        accountName: line.account.accountName,
        accountCode: line.account.code,
        accountId: line.account.id,
        mode: "JOURNAL_ENTRY",
        fromCustomer: "",
        toVendor: "",
        fromPartyType: "SYSTEM",
        toPartyType: "SYSTEM",
        journalEntryNumber: line.journalEntry.entryNumber,
        debitAmount,
        creditAmount,
      };
    });

    let summary:
      | {
          totalBalance: number;
          selectedBalance: number;
          totalAmount: number;
          totalEntries: number;
          breakdown: Record<"Asset" | "Liability" | "Equity" | "Revenue" | "Expense", number>;
        }
      | undefined;

    if (rawSummaryRows) {
      const breakdown: Record<"Asset" | "Liability" | "Equity" | "Revenue" | "Expense", number> = {
        Asset: 0,
        Liability: 0,
        Equity: 0,
        Revenue: 0,
        Expense: 0,
      };
      let totalBalance = 0;
      let selectedBalance = 0;
      let totalAmount = 0;
      let totalEntries = 0;

      for (const r of rawSummaryRows) {
        const accId = Number(r.accountId);
        const debit = Number(r.sumDebit) || 0;
        const credit = Number(r.sumCredit) || 0;
        const bal = accountDelta(r.category, debit, credit);
        totalBalance += bal;
        if (parsedAccountId && accId === parsedAccountId) {
          selectedBalance = bal;
        }
        if (r.category in breakdown) {
          breakdown[r.category as keyof typeof breakdown] += bal;
        }
        totalAmount += Number(r.sumAmount) || 0;
        totalEntries += Number(r.cnt) || 0;
      }

      summary = {
        totalBalance,
        selectedBalance: parsedAccountId && parsedAccountId > 0 ? selectedBalance : totalBalance,
        totalAmount,
        totalEntries,
        breakdown,
      };
    }

    return ok({
      success: true,
      payments,
      total,
      page: isAllLimit ? 1 : page,
      limit: take,
      ...(summary ? { summary } : {}),
    });
  }
);
