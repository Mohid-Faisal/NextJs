import { prisma } from "@/lib/prisma";
import { audit } from "@/lib/audit";
import { createHandler, HttpError, ok } from "@/lib/api/handler";
import { nextJournalEntryNumber, orgWhere } from "@/lib/core/tenant";
import { money } from "@/lib/core/format";

export const POST = createHandler(
  { permission: "view_revenue", errorMessage: "Failed to create closing entry" },
  async ({ req, session }) => {
    const { startDate, endDate } = await req.json();
    if (!startDate || !endDate) throw new HttpError(400, "Start date and end date are required");

    const closeRef = `CLOSE-${startDate}-${endDate}`;
    const existingClosing = await prisma.journalEntry.findFirst({
      where: orgWhere(session, { description: { contains: "Closing Entry" }, reference: { contains: closeRef } }),
    });
    if (existingClosing) {
      return ok({ success: true, message: "Closing entry already exists for this period", data: existingClosing });
    }

    const [accounts, journalEntries] = await Promise.all([
      prisma.chartOfAccount.findMany({ where: orgWhere(session, { category: { in: ["Revenue", "Expense", "Equity"] } }) }),
      prisma.journalEntry.findMany({
        where: orgWhere(session, { date: { lte: new Date(`${endDate}T23:59:59.999Z`) }, isPosted: true }),
        include: { lines: { include: { account: true } } },
      }),
    ]);

    const revenueAccounts = accounts.filter((a) => a.category === "Revenue");
    const expenseAccounts = accounts.filter((a) => a.category === "Expense");
    const equityAccounts = accounts.filter((a) => a.category === "Equity");
    const currentYearEarnings =
      equityAccounts.find((a) => /current year earnings|retained earnings/i.test(a.accountName)) ?? equityAccounts[0];
    if (!currentYearEarnings) throw new HttpError(400, "No equity account found for closing entries");

    const revenueBalances = new Map<number, number>(revenueAccounts.map((a) => [a.id, 0]));
    const expenseBalances = new Map<number, number>(expenseAccounts.map((a) => [a.id, 0]));
    for (const entry of journalEntries) {
      for (const line of entry.lines) {
        if (!line.account) continue;
        const d = money(line.debitAmount);
        const c = money(line.creditAmount);
        if (line.account.category === "Revenue") {
          revenueBalances.set(line.account.id, (revenueBalances.get(line.account.id) || 0) + (c - d));
        } else if (line.account.category === "Expense") {
          expenseBalances.set(line.account.id, (expenseBalances.get(line.account.id) || 0) + (d - c));
        }
      }
    }

    let totalRevenue = 0;
    let totalExpenses = 0;
    revenueBalances.forEach((b) => { if (b > 0) totalRevenue += b; });
    expenseBalances.forEach((b) => { if (b > 0) totalExpenses += b; });
    const netIncome = totalRevenue - totalExpenses;

    if (Math.abs(netIncome) < 0.01) {
      return ok({ success: true, message: "No net income to close for this period", data: null });
    }

    const absIncome = Math.abs(netIncome);
    const isProfit = netIncome > 0;
    const summaryAccount = isProfit ? revenueAccounts[0] : expenseAccounts[0];
    const entryNumber = await nextJournalEntryNumber(prisma, session.organizationId);

    const closingEntry = await prisma.$transaction((tx) =>
      tx.journalEntry.create({
        data: {
          organizationId: session.organizationId,
          entryNumber,
          date: new Date(endDate),
          description: `Closing Entry: Transfer Net Income to Equity for period ${startDate} to ${endDate}`,
          reference: closeRef,
          totalDebit: absIncome,
          totalCredit: absIncome,
          isPosted: true,
          postedAt: new Date(),
          lines: {
            create: [
              {
                accountId: currentYearEarnings.id,
                debitAmount: isProfit ? 0 : absIncome,
                creditAmount: isProfit ? absIncome : 0,
                description: `Close Net ${isProfit ? "Income" : "Loss"} to Current Year Earnings (Revenue: ${totalRevenue.toFixed(2)}, Expenses: ${totalExpenses.toFixed(2)})`,
                reference: closeRef,
              },
              ...(summaryAccount
                ? [
                    {
                      accountId: summaryAccount.id,
                      debitAmount: isProfit ? absIncome : 0,
                      creditAmount: isProfit ? 0 : absIncome,
                      description: `Close Net ${isProfit ? "Income" : "Loss"} Summary`,
                      reference: closeRef,
                    },
                  ]
                : []),
            ],
          },
        },
      })
    );

    await audit(session, req, "period.closed", "JournalEntry", closingEntry.id, {
      periodStart: startDate,
      periodEnd: endDate,
      netIncome,
    });

    return ok({
      success: true,
      message: `Closing entry created successfully. Net Income: ${netIncome.toFixed(2)}`,
      data: closingEntry,
      netIncome,
    });
  }
);
