import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { createHandler, HttpError, ok } from "@/lib/api/handler";
import { orgWhere } from "@/lib/core/tenant";
import { computeBalanceSheetFromAggregates } from "@/components/dashboard/reports/glAccountMath";

export const dynamic = "force-dynamic";

type RawBsRow = {
  accountId: number | bigint;
  isCurrentFy: number | bigint;
  totalDebit: unknown;
  totalCredit: unknown;
};

type RawIsRow = {
  accountId: number | bigint;
  bucket: string | null;
  totalDebit: unknown;
  totalCredit: unknown;
};

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export const GET = createHandler(
  { permission: "view_revenue", errorMessage: "Failed to load financial statement summary" },
  async ({ session, searchParams }) => {
    const mode = (searchParams.get("mode") || "balance-sheet").trim();

    if (mode === "balance-sheet") {
      const rawAsOf = (searchParams.get("asOfDate") || new Date().toISOString().slice(0, 10)).trim();
      if (!DATE_RE.test(rawAsOf)) {
        throw new HttpError(400, "Invalid asOfDate format (expected YYYY-MM-DD)");
      }

      const [yrRaw, moRaw] = rawAsOf.split("-").map(Number);
      const year = yrRaw || new Date().getFullYear();
      const fyStartDate = new Date(`${(moRaw || 1) - 1 >= 6 ? year : year - 1}-07-01T00:00:00.000Z`);
      const asOfEnd = new Date(`${rawAsOf}T23:59:59.999Z`);

      const [accounts, rawRows] = await Promise.all([
        prisma.chartOfAccount.findMany({
          where: orgWhere(session),
          select: { id: true, code: true, accountName: true, category: true, type: true },
          orderBy: [{ category: "asc" }, { code: "asc" }],
        }),
        prisma.$queryRaw<RawBsRow[]>(Prisma.sql`
          SELECT
            l.accountId AS accountId,
            CASE WHEN j.date >= ${fyStartDate} THEN 1 ELSE 0 END AS isCurrentFy,
            COALESCE(SUM(l.debitAmount), 0) AS totalDebit,
            COALESCE(SUM(l.creditAmount), 0) AS totalCredit
          FROM \`JournalEntryLine\` l
          INNER JOIN \`JournalEntry\` j ON j.id = l.journalEntryId
          WHERE j.organizationId = ${session.organizationId}
            AND j.date <= ${asOfEnd}
          GROUP BY l.accountId, isCurrentFy
        `),
      ]);

      const balanceSheet = computeBalanceSheetFromAggregates(
        accounts,
        rawRows.map((r) => ({
          accountId: Number(r.accountId),
          isCurrentFy: Number(r.isCurrentFy) === 1,
          totalDebit: Number(r.totalDebit) || 0,
          totalCredit: Number(r.totalCredit) || 0,
        }))
      );

      return ok({ success: true, asOfDate: rawAsOf, balanceSheet });
    }

    if (mode === "income-statement") {
      const rawFrom = (searchParams.get("dateFrom") || "").trim();
      const rawTo = (searchParams.get("dateTo") || "").trim();
      const groupBy = (searchParams.get("groupBy") || "none").trim();

      if (!DATE_RE.test(rawFrom) || !DATE_RE.test(rawTo)) {
        throw new HttpError(400, "Valid dateFrom and dateTo (YYYY-MM-DD) are required");
      }

      const fromDate = new Date(`${rawFrom}T00:00:00.000Z`);
      const toDate = new Date(`${rawTo}T23:59:59.999Z`);

      const [accounts, rawRows] = await Promise.all([
        prisma.chartOfAccount.findMany({
          where: orgWhere(session, { category: { in: ["Revenue", "Expense"] } }),
          select: { id: true, code: true, accountName: true, category: true, type: true },
          orderBy: [{ category: "asc" }, { code: "asc" }],
        }),
        groupBy === "month"
          ? prisma.$queryRaw<RawIsRow[]>(Prisma.sql`
              SELECT
                l.accountId AS accountId,
                DATE_FORMAT(j.date, '%Y-%m') AS bucket,
                COALESCE(SUM(l.debitAmount), 0) AS totalDebit,
                COALESCE(SUM(l.creditAmount), 0) AS totalCredit
              FROM \`JournalEntryLine\` l
              INNER JOIN \`JournalEntry\` j ON j.id = l.journalEntryId
              INNER JOIN \`ChartOfAccount\` c ON c.id = l.accountId
              WHERE j.organizationId = ${session.organizationId}
                AND j.date >= ${fromDate}
                AND j.date <= ${toDate}
                AND c.category IN ('Revenue', 'Expense')
              GROUP BY l.accountId, DATE_FORMAT(j.date, '%Y-%m')
            `)
          : groupBy === "year"
            ? prisma.$queryRaw<RawIsRow[]>(Prisma.sql`
                SELECT
                  l.accountId AS accountId,
                  CAST(YEAR(j.date) AS CHAR) AS bucket,
                  COALESCE(SUM(l.debitAmount), 0) AS totalDebit,
                  COALESCE(SUM(l.creditAmount), 0) AS totalCredit
                FROM \`JournalEntryLine\` l
                INNER JOIN \`JournalEntry\` j ON j.id = l.journalEntryId
                INNER JOIN \`ChartOfAccount\` c ON c.id = l.accountId
                WHERE j.organizationId = ${session.organizationId}
                  AND j.date >= ${fromDate}
                  AND j.date <= ${toDate}
                  AND c.category IN ('Revenue', 'Expense')
                GROUP BY l.accountId, YEAR(j.date)
              `)
            : prisma.$queryRaw<RawIsRow[]>(Prisma.sql`
                SELECT
                  l.accountId AS accountId,
                  'all' AS bucket,
                  COALESCE(SUM(l.debitAmount), 0) AS totalDebit,
                  COALESCE(SUM(l.creditAmount), 0) AS totalCredit
                FROM \`JournalEntryLine\` l
                INNER JOIN \`JournalEntry\` j ON j.id = l.journalEntryId
                INNER JOIN \`ChartOfAccount\` c ON c.id = l.accountId
                WHERE j.organizationId = ${session.organizationId}
                  AND j.date >= ${fromDate}
                  AND j.date <= ${toDate}
                  AND c.category IN ('Revenue', 'Expense')
                GROUP BY l.accountId
              `),
      ]);

      const aggregates = rawRows.map((r) => ({
        accountId: Number(r.accountId),
        bucket: String(r.bucket ?? "all"),
        totalDebit: Number(r.totalDebit) || 0,
        totalCredit: Number(r.totalCredit) || 0,
      }));

      return ok({ success: true, accounts, aggregates });
    }

    throw new HttpError(400, "Invalid mode (expected balance-sheet or income-statement)");
  }
);
