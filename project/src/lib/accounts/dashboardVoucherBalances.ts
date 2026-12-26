import type { PrismaClient } from "@prisma/client";
import { money } from "@/lib/core/format";
import {
  isCustomerCreditNoteReference,
  isVendorDebitNoteReference,
} from "@/lib/noteFormats";
import {
  compareVoucherChronological,
  computePartyNetAsOf,
  computePartyVoucherDate,
  type InvoiceFieldsForDebitVoucher,
  type LedgerTxnBase,
  type LedgerTxnWithVoucher,
  type PartyKind,
  type PaymentRowForVoucherDate,
} from "@/lib/accounts/partyLedger";

function groupPaymentsByParty(
  rows: Array<{
    id: number;
    partyId: number | null;
    reference: string | null;
    invoice: string | null;
    date: Date | null;
    amount: unknown;
  }>
): Map<number, PaymentRowForVoucherDate[]> {
  const map = new Map<number, PaymentRowForVoucherDate[]>();
  for (const p of rows) {
    if (!p.partyId || !p.date) continue;
    const list = map.get(p.partyId) ?? [];
    list.push({
      id: p.id,
      date: p.date,
      amount: money(p.amount),
      invoice: p.invoice,
      reference: p.reference,
    });
    map.set(p.partyId, list);
  }
  return map;
}

function buildSortedByParty(
  party: PartyKind,
  rows: Array<LedgerTxnBase & { partyId: number }>,
  notesDateMap: Map<string, Date>,
  invoicesMap: Map<string, InvoiceFieldsForDebitVoucher>,
  paymentsByParty: Map<number, PaymentRowForVoucherDate[]>
): Map<number, LedgerTxnWithVoucher[]> {
  const grouped = new Map<number, LedgerTxnBase[]>();
  for (const r of rows) {
    const list = grouped.get(r.partyId) ?? [];
    list.push({
      type: r.type,
      amount: money(r.amount),
      createdAt: r.createdAt,
      invoice: r.invoice,
      reference: r.reference,
    });
    grouped.set(r.partyId, list);
  }

  const sorted = new Map<number, LedgerTxnWithVoucher[]>();
  for (const [partyId, txns] of grouped) {
    const withV = txns.map((t) => ({
      ...t,
      voucherDate: computePartyVoucherDate(t, {
        notesDateMap,
        invoicesMap,
        paymentsForVoucher: paymentsByParty.get(partyId) ?? [],
      }),
    }));
    withV.sort((a, b) => compareVoucherChronological(party, a, b, false));
    sorted.set(partyId, withV);
  }
  return sorted;
}

function buildCreditPayOr(txns: Array<{ type: string; reference: string | null; invoice: string | null }>) {
  const refs = new Set<string>();
  const invs = new Set<string>();
  for (const t of txns) {
    if (t.type !== "CREDIT") continue;
    if (t.reference) refs.add(t.reference);
    if (t.invoice) invs.add(t.invoice);
  }
  const or: object[] = [];
  if (refs.size > 0) or.push({ reference: { in: [...refs] } });
  if (invs.size > 0) or.push({ invoice: { in: [...invs] } });
  return or;
}

/**
 * Month-end AR/AP style nets using the exact voucher-date rules from `partyLedger.ts`.
 */
export async function computeMonthlyPartyNetsUsingVoucherDates(
  prisma: PrismaClient,
  organizationId: number,
  endExclusiveDates: Date[]
): Promise<
  Array<{
    customerNet: number;
    vendorNet: number;
    receivableGross: number;
    payableGross: number;
  }>
> {
  const [allCustomerTx, allVendorTx] = await Promise.all([
    prisma.customerTransaction.findMany({
      where: { organizationId },
      select: { customerId: true, type: true, amount: true, createdAt: true, invoice: true, reference: true },
    }),
    prisma.vendorTransaction.findMany({
      where: { organizationId },
      select: { vendorId: true, type: true, amount: true, createdAt: true, invoice: true, reference: true },
    }),
  ]);

  const creditNoteRefs = Array.from(
    new Set(allCustomerTx.filter((t) => isCustomerCreditNoteReference(t.reference)).map((t) => t.reference!))
  );
  const debitNoteRefs = Array.from(
    new Set(allVendorTx.filter((t) => isVendorDebitNoteReference(t.reference)).map((t) => t.reference!))
  );
  const allInvoiceNums = Array.from(
    new Set([
      ...allCustomerTx.map((t) => t.invoice),
      ...allVendorTx.map((t) => t.invoice),
    ].filter((v): v is string => Boolean(v)))
  );

  const customerIds = Array.from(new Set(allCustomerTx.map((t) => t.customerId)));
  const vendorIds = Array.from(new Set(allVendorTx.map((t) => t.vendorId)));
  const custPayOr = buildCreditPayOr(allCustomerTx);
  const vendPayOr = buildCreditPayOr(allVendorTx);

  const [invoices, creditNotes, debitNotes, customerPayments, vendorPayments] = await Promise.all([
    allInvoiceNums.length > 0
      ? prisma.invoice.findMany({
          where: { organizationId, invoiceNumber: { in: allInvoiceNums } },
          select: {
            invoiceNumber: true,
            invoiceDate: true,
            shipment: { select: { shipmentDate: true } },
          },
        })
      : Promise.resolve([]),
    creditNoteRefs.length > 0
      ? prisma.creditNote.findMany({
          where: { creditNoteNumber: { in: creditNoteRefs } },
          select: { creditNoteNumber: true, date: true },
        })
      : Promise.resolve([]),
    debitNoteRefs.length > 0
      ? prisma.debitNote.findMany({
          where: { debitNoteNumber: { in: debitNoteRefs } },
          select: { debitNoteNumber: true, date: true },
        })
      : Promise.resolve([]),
    customerIds.length > 0 && custPayOr.length > 0
      ? prisma.payment.findMany({
          where: {
            organizationId,
            transactionType: "INCOME",
            fromCustomerId: { in: customerIds },
            OR: custPayOr,
          },
          select: { id: true, fromCustomerId: true, reference: true, invoice: true, date: true, amount: true },
          orderBy: { date: "desc" },
        })
      : Promise.resolve([]),
    vendorIds.length > 0 && vendPayOr.length > 0
      ? prisma.payment.findMany({
          where: {
            organizationId,
            transactionType: "EXPENSE",
            toVendorId: { in: vendorIds },
            OR: vendPayOr,
          },
          select: { id: true, toVendorId: true, reference: true, invoice: true, date: true, amount: true },
          orderBy: { date: "desc" },
        })
      : Promise.resolve([]),
  ]);

  const invoicesMap = new Map<string, InvoiceFieldsForDebitVoucher>(
    invoices.map((inv) => [
      inv.invoiceNumber,
      { shipmentDate: inv.shipment?.shipmentDate ?? undefined, invoiceDate: inv.invoiceDate },
    ])
  );
  const creditNotesMap = new Map<string, Date>(
    creditNotes.filter((c) => c.date).map((c) => [c.creditNoteNumber, c.date])
  );
  const debitNotesMap = new Map<string, Date>(
    debitNotes.filter((d) => d.date).map((d) => [d.debitNoteNumber, d.date])
  );

  const customerSorted = buildSortedByParty(
    "customer",
    allCustomerTx.map((t) => ({ ...t, partyId: t.customerId })),
    creditNotesMap,
    invoicesMap,
    groupPaymentsByParty(customerPayments.map((p) => ({ ...p, partyId: p.fromCustomerId })))
  );
  const vendorSorted = buildSortedByParty(
    "vendor",
    allVendorTx.map((t) => ({ ...t, partyId: t.vendorId })),
    debitNotesMap,
    invoicesMap,
    groupPaymentsByParty(vendorPayments.map((p) => ({ ...p, partyId: p.toVendorId })))
  );

  return endExclusiveDates.map((endExclusive) => {
    let customerNet = 0;
    let receivableGross = 0;
    for (const sorted of customerSorted.values()) {
      const bal = computePartyNetAsOf("customer", sorted, endExclusive);
      customerNet += bal;
      if (bal < 0) receivableGross += Math.abs(bal);
    }

    let vendorNet = 0;
    let payableGross = 0;
    for (const sorted of vendorSorted.values()) {
      const bal = computePartyNetAsOf("vendor", sorted, endExclusive);
      vendorNet += bal;
      if (bal > 0) payableGross += bal;
    }

    return { customerNet, vendorNet, receivableGross, payableGross };
  });
}
