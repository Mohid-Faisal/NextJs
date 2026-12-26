import { prisma } from "@/lib/prisma";
import { nextJournalEntryNumber } from "@/lib/core/tenant";
import { parseDateInputAsLocalDate } from "@/lib/noteFormats";

/**
 * Creates a balanced journal entry for a payment processed via /api/accounts/payments/process.
 * Pass the transaction client as `db` so the JE number and inserts commit/roll back atomically.
 */
export async function createJournalEntryForPaymentProcess(
  payment: { id: number; date?: Date | null },
  body: {
    paymentAmount: number | string;
    paymentType: "CUSTOMER_PAYMENT" | "VENDOR_PAYMENT";
    description?: string;
    paymentDate?: string;
    debitAccountId: number;
    creditAccountId: number;
    reference?: string;
  },
  invoice: { id?: number | null; invoiceNumber: string },
  organizationId: number,
  db: any = prisma
) {
  const entryNumber = await nextJournalEntryNumber(db, organizationId);
  const journalEntryDate = body.paymentDate
    ? parseDateInputAsLocalDate(body.paymentDate)
    : payment.date
      ? parseDateInputAsLocalDate(payment.date)
      : new Date();

  const paymentKey = `Payment-${payment.id}`;
  const label = body.paymentType === "CUSTOMER_PAYMENT" ? "Customer" : "Vendor";
  const amount = Number(body.paymentAmount);
  const userRef = body.reference ? ` (Ref: ${body.reference})` : "";

  const entry = await db.journalEntry.create({
    data: {
      organizationId,
      entryNumber,
      date: journalEntryDate,
      description: `Invoice Payment: ${label} payment for ${invoice.invoiceNumber} - ${body.description || "No description"}${userRef}`,
      reference: paymentKey,
      paymentId: payment.id,
      invoiceId: invoice?.id ?? null,
      totalDebit: amount,
      totalCredit: amount,
      isPosted: true,
      postedAt: journalEntryDate,
    },
  });

  await Promise.all([
    db.journalEntryLine.create({
      data: {
        organizationId,
        journalEntryId: entry.id,
        accountId: body.debitAccountId,
        debitAmount: amount,
        creditAmount: 0,
        description: `Debit: ${label} payment`,
        reference: paymentKey,
      },
    }),
    db.journalEntryLine.create({
      data: {
        organizationId,
        journalEntryId: entry.id,
        accountId: body.creditAccountId,
        debitAmount: 0,
        creditAmount: amount,
        description: `Credit: ${label} payment`,
        reference: paymentKey,
      },
    }),
  ]);

  return entry;
}
