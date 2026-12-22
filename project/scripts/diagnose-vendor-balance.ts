/**
 * Read-only diagnostic script to inspect why a vendor's running balance is negative/unexpected.
 * Usage: npx tsx scripts/diagnose-vendor-balance.ts 3
 */
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const vendorId = parseInt(process.argv[2] || "3", 10);
  if (!Number.isFinite(vendorId)) {
    throw new Error("Pass a numeric vendorId, e.g.: npx tsx scripts/diagnose-vendor-balance.ts 3");
  }

  const vendor = await prisma.vendors.findUnique({
    where: { id: vendorId },
    select: { id: true, organizationId: true, CompanyName: true, PersonName: true, currentBalance: true },
  });
  if (!vendor) {
    console.log(`Vendor ${vendorId} not found`);
    return;
  }
  console.log("VENDOR:", vendor);

  const [txs, invoices, payments, debitNotes] = await Promise.all([
    prisma.vendorTransaction.findMany({ where: { vendorId }, orderBy: { createdAt: "asc" } }),
    prisma.invoice.findMany({
      where: { vendorId, profile: "Vendor", status: { not: "Cancelled" } },
      select: { id: true, invoiceNumber: true, totalAmount: true, shipmentId: true },
    }),
    prisma.payment.findMany({
      where: { toVendorId: vendorId, transactionType: "EXPENSE" },
      select: { id: true, amount: true, date: true, reference: true, invoice: true, description: true },
    }),
    prisma.debitNote.findMany({
      where: { vendorId },
      select: { id: true, debitNoteNumber: true, type: true, amount: true, date: true, description: true },
    }),
  ]);

  let startBal = 0;
  let debitSum = 0;
  let creditSum = 0;
  const startRows = [];
  for (const t of txs) {
    const amt = Number(t.amount || 0);
    if (t.reference?.startsWith("STARTING-BALANCE")) {
      startRows.push({ id: t.id, type: t.type, amt, ref: t.reference, date: t.createdAt.toISOString(), desc: t.description });
      if (startRows.length === 1) startBal = t.type === "DEBIT" ? amt : -amt;
    } else if (t.type === "DEBIT") debitSum += amt;
    else if (t.type === "CREDIT") creditSum += amt;
  }

  console.log("\nSTARTING-BALANCE ROWS:", startRows);
  console.log("SUMMARY:", {
    txCount: txs.length,
    startBal,
    debitSum,
    creditSum,
    computedBalance: startBal + debitSum - creditSum,
    storedBalance: Number(vendor.currentBalance || 0),
    invoiceCount: invoices.length,
    invoiceSum: invoices.reduce((s, i) => s + Number(i.totalAmount || 0), 0),
    paymentCount: payments.length,
    paymentSum: payments.reduce((s, p) => s + Number(p.amount || 0), 0),
    debitNoteCount: debitNotes.length,
  });

  // Duplicate CREDIT rows (same reference + invoice + amount)
  const seenCredit = new Map<string, typeof txs>();
  for (const t of txs) {
    if (t.type !== "CREDIT" || !t.reference || t.reference.startsWith("STARTING-BALANCE")) continue;
    const key = `${t.reference.trim()}|${(t.invoice || "").trim()}|${Number(t.amount || 0).toFixed(2)}`;
    seenCredit.set(key, [...(seenCredit.get(key) || []), t]);
  }
  const dupCredits = [...seenCredit.entries()].filter(([, arr]) => arr.length > 1);
  console.log("\nDUPLICATE CREDIT ROWS:", dupCredits.length);
  for (const [k, arr] of dupCredits) {
    console.log(" ", k, arr.map((x) => ({ id: x.id, date: x.createdAt.toISOString(), desc: x.description })));
  }

  // CREDIT rows without matching Payment or DebitNote
  const payRefs = new Set(payments.map((p) => p.reference?.trim()).filter(Boolean));
  const dnRefs = new Set(debitNotes.map((d) => d.debitNoteNumber?.trim()).filter(Boolean));
  const orphanCredits = txs.filter(
    (t) =>
      t.type === "CREDIT" &&
      !t.reference?.startsWith("STARTING-BALANCE") &&
      !(t.reference && (payRefs.has(t.reference.trim()) || dnRefs.has(t.reference.trim())))
  );
  console.log("\nORPHAN CREDIT TXS (no matching Payment/DebitNote ref):", orphanCredits.length);
  console.log(
    "  ORPHAN CREDIT SUM:",
    orphanCredits.reduce((s, t) => s + Number(t.amount || 0), 0)
  );
  for (const t of orphanCredits.slice(0, 25)) {
    console.log(" ", { id: t.id, amt: Number(t.amount), ref: t.reference, inv: t.invoice, date: t.createdAt.toISOString(), desc: t.description });
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
