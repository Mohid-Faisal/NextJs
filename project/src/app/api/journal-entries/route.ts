import { prisma } from "@/lib/prisma";
import { createHandler, HttpError, ok } from "@/lib/api/handler";
import { findOrgJournalEntry, nextJournalEntryNumber, orgData, orgWhere } from "@/lib/core/tenant";
import { parseListPaging } from "@/lib/core/format";
import { parseDateInputAsLocalDate } from "@/lib/noteFormats";
import {
  assertTransition,
  JOURNAL_ENTRY_STATUS_MACHINE,
  toJournalEntryState,
} from "@/lib/stateMachines";

export const GET = createHandler(
  { permission: "view_revenue", errorMessage: "Failed to fetch journal entries" },
  async ({ session, searchParams }) => {
    const { page, take: limit, skip } = parseListPaging(searchParams, 50);
    const search = searchParams.get("search");
    const fromDate = searchParams.get("fromDate");
    const toDate = searchParams.get("toDate");
    const isPosted = searchParams.get("isPosted");

    const where: any = {
      ...orgWhere(session),
      ...(search ? { OR: [{ description: { contains: search } }, { entryNumber: { contains: search } }, { reference: { contains: search } }] } : {}),
      ...(fromDate || toDate
        ? {
            date: {
              ...(fromDate ? { gte: new Date(fromDate) } : {}),
              ...(toDate ? { lte: new Date(`${toDate}T23:59:59.999Z`) } : {}),
            },
          }
        : {}),
      ...(isPosted && isPosted !== "all" ? { isPosted: isPosted === "true" } : {}),
    };

    const [total, entries] = await Promise.all([
      prisma.journalEntry.count({ where }),
      prisma.journalEntry.findMany({
        where,
        select: {
          id: true,
          entryNumber: true,
          date: true,
          description: true,
          reference: true,
          totalDebit: true,
          totalCredit: true,
          isPosted: true,
          postedAt: true,
          lines: {
            select: {
              id: true,
              accountId: true,
              debitAmount: true,
              creditAmount: true,
              description: true,
              reference: true,
              account: { select: { id: true, code: true, accountName: true, category: true, type: true } },
            },
          },
        },
        orderBy: { date: "desc" },
        skip,
        take: limit,
      }),
    ]);

    return ok({ success: true, data: entries, total, page, limit });
  }
);

export const POST = createHandler(
  { permission: "manage_billing", errorMessage: "Failed to create journal entry" },
  async ({ req, session }) => {
    const { date, description, reference, lines } = await req.json();
    if (!date || !description || !Array.isArray(lines) || lines.length < 2) {
      throw new HttpError(400, "Date, description, and at least 2 lines are required");
    }

    const totalDebit = lines.reduce((sum: number, l: any) => sum + Number(l.debitAmount || 0), 0);
    const totalCredit = lines.reduce((sum: number, l: any) => sum + Number(l.creditAmount || 0), 0);
    if (Math.abs(totalDebit - totalCredit) > 0.01) {
      throw new HttpError(400, "Total debits must equal total credits");
    }

    for (const line of lines) {
      if (!line.accountId) throw new HttpError(400, "Each line must have an account");
      const d = Number(line.debitAmount || 0);
      const c = Number(line.creditAmount || 0);
      if (d === 0 && c === 0) throw new HttpError(400, "Each line must have either debit or credit amount");
      if (d > 0 && c > 0) throw new HttpError(400, "Each line cannot have both debit and credit amounts");
    }

    const accountIds = [...new Set(lines.map((l: any) => parseInt(String(l.accountId), 10)))];
    const ownedAccounts = await prisma.chartOfAccount.findMany({
      where: orgWhere(session, { id: { in: accountIds } }),
      select: { id: true },
    });
    const ownedSet = new Set(ownedAccounts.map((a) => a.id));
    for (const line of lines) {
      if (!ownedSet.has(parseInt(String(line.accountId), 10))) {
        throw new HttpError(404, `Account ${line.accountId} not found`);
      }
    }

    const journalEntry = await prisma.$transaction(async (tx) => {
      const entryNumber = await nextJournalEntryNumber(tx, session.organizationId);
      const entry = await tx.journalEntry.create({
        data: orgData(session, {
          entryNumber,
          date: parseDateInputAsLocalDate(date),
          description,
          reference,
          totalDebit,
          totalCredit,
          isPosted: false,
        }),
      });
      await tx.journalEntryLine.createMany({
        data: lines.map((l: any) => ({
          organizationId: session.organizationId,
          journalEntryId: entry.id,
          accountId: l.accountId,
          debitAmount: l.debitAmount || 0,
          creditAmount: l.creditAmount || 0,
          description: l.description,
          reference: l.reference,
        })),
      });
      const entryLines = await tx.journalEntryLine.findMany({
        where: { journalEntryId: entry.id },
        orderBy: { id: "asc" },
      });
      return { ...entry, lines: entryLines };
    });

    return ok({ success: true, data: journalEntry, message: "Journal entry created successfully" });
  }
);

export const PUT = createHandler(
  { permission: "manage_billing", errorMessage: "Failed to post journal entry" },
  async ({ req, session }) => {
    const { action, entryId } = await req.json();
    if (action !== "post" || !entryId) throw new HttpError(400, "Invalid action");

    const entry = await findOrgJournalEntry(session, parseInt(String(entryId), 10), { lines: true });
    if (!entry) throw new HttpError(404, "Journal entry not found");
    assertTransition(JOURNAL_ENTRY_STATUS_MACHINE, toJournalEntryState(entry.isPosted), "POSTED");

    await prisma.journalEntry.update({ where: { id: entry.id }, data: { isPosted: true, postedAt: new Date() } });
    return ok({ success: true, message: "Journal entry posted successfully" });
  }
);
