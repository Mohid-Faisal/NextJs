/**
 * Reconcile overpaid customer/vendor payments and sync invoice statuses.
 *
 * Finds payments tied to an invoice where either:
 *  - payment.amount > sum(payment.allocations) (excess not yet allocated), or
 *  - payment has no PaymentAllocation rows yet.
 * Also syncs any invoice whose stored status differs from calculateInvoicePaymentStatus.
 *
 * Dry-run by default. Pass --apply to write changes.
 *
 *   npx tsx scripts/reconcile-overpayments.ts
 *   npx tsx scripts/reconcile-overpayments.ts --apply
 */
import { PrismaClient } from "@prisma/client";
import {
  calculateInvoicePaymentStatus,
  reallocatePaymentAcrossInvoices,
} from "../src/lib/accounts/invoicePayments";
import { money } from "../src/lib/money";

const prisma = new PrismaClient();
const APPLY = process.argv.includes("--apply");

async function main() {
  console.log(
    `=== OVERPAYMENT & INVOICE STATUS RECONCILIATION (${APPLY ? "APPLY" : "DRY RUN"}) ===\n`
  );

  const payments = await prisma.payment.findMany({
    where: {
      invoice: { not: null },
      transactionType: { in: ["INCOME", "EXPENSE"] },
    },
    orderBy: [{ date: "asc" }, { id: "asc" }],
    select: {
      id: true,
      organizationId: true,
      transactionType: true,
      invoice: true,
      amount: true,
      fromCustomerId: true,
      toVendorId: true,
      allocations: { select: { invoiceId: true, amount: true } },
    },
  });

  let reallocatedCount = 0;
  for (const p of payments) {
    if (!p.invoice) continue;
    if (p.transactionType === "INCOME" && !p.fromCustomerId) continue;
    if (p.transactionType === "EXPENSE" && !p.toVendorId) continue;

    const payAmt = money(p.amount);
    const allocSum = p.allocations.reduce((s, a) => s + money(a.amount), 0);
    const unallocated = Math.round((payAmt - allocSum) * 100) / 100;

    if (p.allocations.length === 0 || unallocated > 0.01) {
      console.log(
        `Payment #${p.id} (org ${p.organizationId}, ${p.transactionType}, invoice ${p.invoice}): amount=${payAmt}, allocated=${allocSum}, unallocated=${unallocated}`
      );
      reallocatedCount++;
      if (APPLY) {
        await reallocatePaymentAcrossInvoices(prisma, p.organizationId, p.id);
      }
    }
  }

  // Sync any invoice whose stored status disagrees with calculated status
  const invoices = await prisma.invoice.findMany({
    where: { status: { not: "Cancelled" } },
    select: {
      id: true,
      organizationId: true,
      invoiceNumber: true,
      totalAmount: true,
      status: true,
    },
  });

  let statusFixedCount = 0;
  for (const inv of invoices) {
    const computed = await calculateInvoicePaymentStatus(
      prisma,
      inv.invoiceNumber,
      money(inv.totalAmount),
      inv.organizationId,
      inv.id
    );
    if (computed.status !== inv.status) {
      console.log(
        `Invoice ${inv.invoiceNumber} (org ${inv.organizationId}): status "${inv.status}" -> "${computed.status}" (paid ${computed.totalPaid} / ${computed.totalAmount})`
      );
      statusFixedCount++;
      if (APPLY) {
        await prisma.invoice.update({
          where: { id: inv.id },
          data: { status: computed.status },
        });
      }
    }
  }

  console.log(
    `\nSummary: ${reallocatedCount} payment(s) to reallocate, ${statusFixedCount} invoice status(es) to sync.${
      APPLY ? " Applied." : " Run with --apply to write."
    }`
  );
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
