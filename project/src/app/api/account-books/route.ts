import { prisma } from "@/lib/prisma";
import { createHandler, ok } from "@/lib/api/handler";
import { orgWhere } from "@/lib/core/tenant";
import { parseListPaging } from "@/lib/core/format";

export const dynamic = "force-dynamic";

export const GET = createHandler(
  { permission: "view_revenue", errorMessage: "Failed to fetch account book entries" },
  async ({ session, searchParams }) => {
    const accountId = searchParams.get("accountId");
    const category = searchParams.get("category");
    const dateFrom = searchParams.get("dateFrom");
    const dateTo = searchParams.get("dateTo");
    const rawLimit = searchParams.get("limit")?.toLowerCase();
    const isAllLimit = rawLimit === "all" || rawLimit === "none";
    const { take: limit } = parseListPaging(searchParams, 1000);

    const parsedAccountId = accountId ? parseInt(accountId, 10) : null;
    const hasCategory = Boolean(category && category !== "all-categories");

    const where: any = {
      ...orgWhere(session),
      ...(dateFrom || dateTo
        ? {
            date: {
              ...(dateFrom ? { gte: new Date(`${dateFrom}T00:00:00.000Z`) } : {}),
              ...(dateTo ? { lte: new Date(`${dateTo}T23:59:59.999Z`) } : {}),
            },
          }
        : {}),
      ...(hasCategory
        ? { lines: { some: { account: { category, organizationId: session.organizationId } } } }
        : parsedAccountId
          ? { lines: { some: { accountId: parsedAccountId } } }
          : {}),
    };

    const [total, journalEntries] = await Promise.all([
      prisma.journalEntry.count({ where }),
      prisma.journalEntry.findMany({
        where,
        include: { lines: { include: { account: true } } },
        orderBy: { date: "desc" },
        ...(isAllLimit ? {} : limit ? { take: limit } : {}),
      }),
    ]);

    const payments = journalEntries.flatMap((entry) =>
      entry.lines
        .filter((line) => {
          if (parsedAccountId && line.accountId !== parsedAccountId) return false;
          if (hasCategory && line.account.category !== category) return false;
          return true;
        })
        .map((line) => ({
          id: `${entry.id}-${line.id}`,
          date: entry.date,
          description: line.description || entry.description,
          amount: line.debitAmount > 0 ? line.debitAmount : line.creditAmount,
          reference: line.reference || entry.reference,
          transactionType: line.debitAmount > 0 ? "DEBIT" : "CREDIT",
          category: line.account.category,
          accountName: line.account.accountName,
          accountCode: line.account.code,
          accountId: line.account.id,
          mode: "JOURNAL_ENTRY",
          fromCustomer: "",
          toVendor: "",
          fromPartyType: "SYSTEM",
          toPartyType: "SYSTEM",
          journalEntryNumber: entry.entryNumber,
          debitAmount: line.debitAmount,
          creditAmount: line.creditAmount,
        }))
    );

    return ok({ success: true, payments, total });
  }
);
