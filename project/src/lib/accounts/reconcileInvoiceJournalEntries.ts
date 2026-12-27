import { prisma } from "@/lib/prisma";
import type { SessionPayload } from "@/lib/core/auth";
import { nextJournalEntryNumber } from "@/lib/core/tenant";
import { money } from "@/lib/core/format";
import { defaultAccounts } from "@/lib/accounts/defaultAccounts";

type CoreAccounts = { arId: number; apId: number; revId: number; expId: number };

function buildDateFilter(dateFrom?: string | Date, dateTo?: string | Date) {
  if (!dateFrom && !dateTo) return undefined;
  return {
    ...(dateFrom ? { gte: new Date(dateFrom) } : {}),
    ...(dateTo ? { lte: new Date(dateTo) } : {}),
  };
}

function buildJeLines(isCustomer: boolean, accs: CoreAccounts, amount: number, invNum: string) {
  return isCustomer
    ? [
        { accountId: accs.arId, debitAmount: amount, creditAmount: 0, description: "Debit: Customer owes money", reference: invNum },
        { accountId: accs.revId, debitAmount: 0, creditAmount: amount, description: "Credit: Revenue earned", reference: invNum },
      ]
    : [
        { accountId: accs.expId, debitAmount: amount, creditAmount: 0, description: "Debit: Expense incurred", reference: invNum },
        { accountId: accs.apId, debitAmount: 0, creditAmount: amount, description: "Credit: Accounts payable increased", reference: invNum },
      ];
}

/**
 * Reconciles General Ledger Journal Entries with active Invoices (idempotent).
 * Ensures every non-cancelled customer/vendor invoice has a matching JE, repairs
 * drifted amounts/dates/accounts, heals vendor invoices with bogus customerId,
 * and cleans up orphaned invoice JEs.
 */
export async function reconcileInvoiceJournalEntries(
  session: SessionPayload,
  dateFrom?: string | Date,
  dateTo?: string | Date
): Promise<{ created: number; updated: number; removed: number }> {
  const orgId = session.organizationId;
  if (!orgId) return { created: 0, updated: 0, removed: 0 };

  if ((await prisma.chartOfAccount.count({ where: { organizationId: orgId } })) === 0) {
    await prisma.chartOfAccount.createMany({
      data: defaultAccounts.map((acc) => ({ ...acc, organizationId: orgId, isActive: true })),
    });
  }

  const coa = await prisma.chartOfAccount.findMany({
    where: {
      organizationId: orgId,
      accountName: { in: ["Accounts Receivable", "Accounts Payable", "Logistics Services Revenue", "Vendor Expense"] },
    },
    select: { id: true, accountName: true, category: true },
  });

  const ar = coa.find((a) => a.accountName === "Accounts Receivable");
  const ap = coa.find((a) => a.accountName === "Accounts Payable");
  const rev = coa.find((a) => a.accountName === "Logistics Services Revenue" && a.category === "Revenue");
  const exp = coa.find((a) => a.accountName === "Vendor Expense" && a.category === "Expense");
  if (!ar || !rev || !ap || !exp) {
    console.warn("Reconcile invoices: missing essential chart of accounts for org", orgId);
    return { created: 0, updated: 0, removed: 0 };
  }
  const accs: CoreAccounts = { arId: ar.id, apId: ap.id, revId: rev.id, expId: exp.id };

  const dateCond = buildDateFilter(dateFrom, dateTo);
  const invoices = await prisma.invoice.findMany({
    where: {
      organizationId: orgId,
      ...(dateCond ? { OR: [{ shipment: { shipmentDate: dateCond } }, { shipment: null, invoiceDate: dateCond }] } : {}),
    },
    select: {
      id: true,
      invoiceNumber: true,
      totalAmount: true,
      status: true,
      profile: true,
      vendorId: true,
      customerId: true,
      invoiceDate: true,
      createdAt: true,
      trackingNumber: true,
      shipment: { select: { id: true, shipmentDate: true, trackingId: true } },
    },
  });
  if (invoices.length === 0) return { created: 0, updated: 0, removed: 0 };

  const invoiceNumbers = invoices.map((i) => (i.invoiceNumber ?? "").trim()).filter(Boolean);
  const existingJEs = await prisma.journalEntry.findMany({
    where: { organizationId: orgId, reference: { in: invoiceNumbers } },
    select: {
      id: true,
      reference: true,
      totalDebit: true,
      date: true,
      lines: { select: { accountId: true } },
    },
  });
  const jeByRef = new Map(existingJEs.filter((j) => j.reference).map((j) => [j.reference!, j]));

  let created = 0;
  let updated = 0;
  let removed = 0;

  for (const inv of invoices) {
    const invNum = (inv.invoiceNumber ?? "").trim();
    const amount = money(inv.totalAmount);
    if (!invNum || inv.status === "Cancelled" || amount <= 0) continue;

    // Check `inv.profile === "Vendor"` FIRST so a vendor invoice with bogus customerId is never treated as customer revenue.
    const isVendor = inv.profile === "Vendor" || (inv.profile !== "Customer" && inv.vendorId != null && inv.customerId == null);
    const isCustomer = !isVendor && (inv.profile === "Customer" || inv.customerId != null);
    if (!isVendor && !isCustomer) continue;

    if (isVendor && inv.customerId != null) {
      const hijackedId = inv.customerId;
      await prisma.invoice.update({ where: { id: inv.id }, data: { customerId: null } });
      const bogus = await prisma.customerTransaction.findMany({
        where: { organizationId: orgId, customerId: hijackedId, type: "DEBIT", OR: [{ reference: invNum }, { invoice: invNum }] },
      });
      if (bogus.length > 0) {
        const bogusSum = bogus.reduce((s, t) => s + money(t.amount), 0);
        await prisma.customerTransaction.deleteMany({ where: { id: { in: bogus.map((t) => t.id) } } });
        await prisma.customers.update({ where: { id: hijackedId }, data: { currentBalance: { increment: bogusSum } } });
      }
    }

    const entryDate = inv.shipment?.shipmentDate || inv.invoiceDate || inv.createdAt || new Date();
    const tracking = inv.shipment?.trackingId || inv.trackingNumber || invNum;
    const desc = `${isCustomer ? "Customer" : "Vendor"} invoice for shipment ${tracking}`;
    const linesData = buildJeLines(isCustomer, accs, amount, invNum);
    const existingJE = jeByRef.get(invNum);

    if (!existingJE) {
      await prisma.$transaction(
        async (tx) => {
          const entryNumber = await nextJournalEntryNumber(tx, orgId);
          await tx.journalEntry.create({
            data: {
              organizationId: orgId,
              entryNumber,
              date: entryDate,
              description: desc,
              reference: invNum,
              totalDebit: amount,
              totalCredit: amount,
              isPosted: true,
              postedAt: entryDate,
              lines: { create: linesData },
            },
          });
        },
        { timeout: 20000, maxWait: 10000 }
      );
      created++;
    } else {
      const amountDiff = Math.abs(money(existingJE.totalDebit) - amount) > 0.009;
      const dateDiff = new Date(existingJE.date).toISOString().slice(0, 10) !== new Date(entryDate).toISOString().slice(0, 10);
      const expectedRevExp = isCustomer ? accs.revId : accs.expId;
      const expectedParty = isCustomer ? accs.arId : accs.apId;
      const missingLine =
        !existingJE.lines.some((l) => l.accountId === expectedRevExp) ||
        !existingJE.lines.some((l) => l.accountId === expectedParty);

      if (amountDiff || dateDiff || missingLine) {
        await prisma.$transaction(
          async (tx) => {
            await tx.journalEntry.update({
              where: { id: existingJE.id },
              data: { date: entryDate, postedAt: entryDate, totalDebit: amount, totalCredit: amount, description: desc },
            });
            await tx.journalEntryLine.deleteMany({ where: { journalEntryId: existingJE.id } });
            await tx.journalEntryLine.createMany({
              data: linesData.map((l) => ({ ...l, journalEntryId: existingJE.id })),
            });
          },
          { timeout: 20000, maxWait: 10000 }
        );
        updated++;
      }
    }
  }

  // Two-way cleanup: remove orphaned Revenue / Vendor Expense JEs whose invoices were deleted
  const [candidateJEs, existingInvoices] = await Promise.all([
    prisma.journalEntry.findMany({
      where: {
        organizationId: orgId,
        lines: { some: { accountId: { in: [accs.revId, accs.expId] } } },
        ...(dateCond ? { date: dateCond } : {}),
      },
      select: { id: true, reference: true },
    }),
    prisma.invoice.findMany({ where: { organizationId: orgId }, select: { invoiceNumber: true } }),
  ]);

  const existingSet = new Set(existingInvoices.map((i) => i.invoiceNumber?.trim()).filter((n): n is string => Boolean(n)));
  const orphanedJEIds = candidateJEs
    .filter((je) => {
      const ref = (je.reference ?? "").trim();
      return /^(V-)?\d{4,8}$/.test(ref) && !existingSet.has(ref) && !existingSet.has(ref.replace(/^V-/, ""));
    })
    .map((je) => je.id);

  if (orphanedJEIds.length > 0) {
    await prisma.$transaction(
      async (tx) => {
        await tx.journalEntryLine.deleteMany({ where: { journalEntryId: { in: orphanedJEIds } } });
        await tx.journalEntry.deleteMany({ where: { id: { in: orphanedJEIds } } });
      },
      { timeout: 20000, maxWait: 10000 }
    );
    removed += orphanedJEIds.length;
  }

  return { created, updated, removed };
}
