import { createJournalEntryForPaymentProcess } from "@/lib/accounts/createJournalEntryForPaymentProcess";
import { addCustomerTransaction, addVendorTransaction } from "@/lib/server/ledger";
import { money, round2 } from "@/lib/core/format";
import { parseDateInputAsLocalDate } from "@/lib/noteFormats";

export type PlannedAllocation = { invoiceId: number; invoiceNumber: string; amount: number };

const OUTSTANDING_STATUSES = ["Unpaid", "Partial", "Overdue", "Pending"];

function requireOrgId(organizationId: number | undefined | null): number {
  if (organizationId == null || !Number.isFinite(organizationId)) {
    throw new Error("organizationId is required for invoice payment operations");
  }
  return organizationId;
}

const invoiceKey = (organizationId: number, invoiceNumber: string) => ({
  organizationId_invoiceNumber: { organizationId, invoiceNumber },
});

function unallocatedDirectAmount(
  row: { amount: unknown; allocations?: Array<{ invoiceId: number; amount: unknown }> },
  invoiceId: number
): number {
  const allocs = row.allocations ?? [];
  if (allocs.some((a) => a.invoiceId === invoiceId)) return 0;
  const allocatedElsewhere = allocs.reduce((s, a) => s + money(a.amount ?? 0), 0);
  return Math.max(0, round2(money(row.amount ?? 0) - allocatedElsewhere));
}

/** Pure FIFO split of an excess amount across outstanding invoices. */
export function planFifoAllocations(
  invoices: Array<{ id: number; invoiceNumber: string; totalAmount: number }>,
  paidById: Map<number, number>,
  excessAmount: number
): PlannedAllocation[] {
  const out: PlannedAllocation[] = [];
  let remaining = round2(excessAmount);
  for (const invoice of invoices) {
    if (remaining <= 0.009) break;
    const due = Math.max(0, round2(money(invoice.totalAmount) - round2(paidById.get(invoice.id) ?? 0)));
    if (due <= 0.009) continue;
    const amount = round2(Math.min(remaining, due));
    if (amount <= 0) continue;
    out.push({ invoiceId: invoice.id, invoiceNumber: invoice.invoiceNumber, amount });
    remaining = round2(remaining - amount);
  }
  return out;
}

async function paidTotalsForInvoices(
  prisma: any, organizationId: number, invoices: Array<{ id: number; invoiceNumber: string }>, transactionType: "INCOME" | "EXPENSE"
): Promise<Map<number, number>> {
  const totals = new Map<number, number>(invoices.map((i) => [i.id, 0]));
  if (invoices.length === 0) return totals;

  const [allocRows, directPayments] = await Promise.all([
    prisma.paymentAllocation.groupBy({ by: ["invoiceId"], where: { organizationId, invoiceId: { in: invoices.map((i) => i.id) } }, _sum: { amount: true } }),
    prisma.payment.findMany({
      where: { organizationId, transactionType, invoice: { in: invoices.map((i) => i.invoiceNumber) } },
      select: { invoice: true, amount: true, allocations: { select: { invoiceId: true, amount: true } } },
    }),
  ]);
  for (const row of allocRows) totals.set(row.invoiceId, round2(money(row._sum.amount ?? 0)));

  const numberToId = new Map(invoices.map((i) => [i.invoiceNumber, i.id]));
  for (const row of directPayments) {
    const id = row.invoice ? numberToId.get(row.invoice) : undefined;
    if (id == null) continue;
    const unallocated = unallocatedDirectAmount(row, id);
    if (unallocated > 0) totals.set(id, round2((totals.get(id) ?? 0) + unallocated));
  }
  return totals;
}

async function refreshInvoiceStatus(prisma: any, organizationId: number, inv: { id: number; invoiceNumber: string; totalAmount: unknown }) {
  const st = await calculateInvoicePaymentStatus(prisma, inv.invoiceNumber, money(inv.totalAmount), organizationId, inv.id);
  await prisma.invoice.update({ where: invoiceKey(organizationId, inv.invoiceNumber), data: { status: st.status } });
  return st;
}

async function persistAllocationsAndStatuses(prisma: any, organizationId: number, paymentId: number, items: PlannedAllocation[]) {
  const positive = items.filter((i) => i.amount > 0);
  if (positive.length > 0) {
    await prisma.paymentAllocation.createMany({
      data: positive.map((i) => ({ organizationId, paymentId, invoiceId: i.invoiceId, amount: i.amount })),
    });
  }
  for (const invNum of new Set(items.map((i) => i.invoiceNumber))) {
    const inv = await prisma.invoice.findUnique({ where: invoiceKey(organizationId, invNum), select: { id: true, totalAmount: true, invoiceNumber: true } });
    if (inv) await refreshInvoiceStatus(prisma, organizationId, inv);
  }
}

async function planExcessAllocations(
  prisma: any, organizationId: number, paymentType: "CUSTOMER_PAYMENT" | "VENDOR_PAYMENT",
  customerId: number | null, vendorId: number | null, excludeInvoiceNumber: string, excessAmount: number
): Promise<PlannedAllocation[]> {
  const isCust = paymentType === "CUSTOMER_PAYMENT";
  if ((isCust && customerId == null) || (!isCust && vendorId == null)) return [];

  const outstanding = await prisma.invoice.findMany({
    where: { organizationId, ...(isCust ? { customerId } : { vendorId }), status: { in: OUTSTANDING_STATUSES }, invoiceNumber: { not: excludeInvoiceNumber } },
    include: { shipment: { select: { shipmentDate: true } } },
  });
  outstanding.sort((a: any, b: any) => new Date(a.shipment?.shipmentDate || a.invoiceDate).getTime() - new Date(b.shipment?.shipmentDate || b.invoiceDate).getTime());

  const paidById = await paidTotalsForInvoices(prisma, organizationId, outstanding, isCust ? "INCOME" : "EXPENSE");
  return planFifoAllocations(
    outstanding.map((i: any) => ({ id: i.id, invoiceNumber: i.invoiceNumber, totalAmount: money(i.totalAmount) })),
    paidById,
    excessAmount
  );
}

export async function allocateExcessPayment(
  prisma: any, customerId: number | null, vendorId: number | null, excessAmount: number,
  originalInvoiceNumber: string, paymentReference: string, paymentType: "CUSTOMER_PAYMENT" | "VENDOR_PAYMENT",
  _paymentDate?: string | Date, organizationId?: number, paymentId?: number
) {
  const orgId = requireOrgId(organizationId);
  const planned = await planExcessAllocations(prisma, orgId, paymentType, customerId, vendorId, originalInvoiceNumber, excessAmount);

  let resolvedPaymentId = paymentId;
  if (resolvedPaymentId == null && paymentReference) {
    resolvedPaymentId = (await prisma.payment.findFirst({ where: { organizationId: orgId, reference: paymentReference }, select: { id: true } }))?.id;
  }
  if (resolvedPaymentId != null) await persistAllocationsAndStatuses(prisma, orgId, resolvedPaymentId, planned);

  const allocated = planned.reduce((s, p) => s + p.amount, 0);
  return {
    allocations: planned.map((p) => ({ invoiceNumber: p.invoiceNumber, amount: p.amount, status: "" })),
    remainingUnallocated: Math.max(0, excessAmount - allocated),
    totalAllocated: allocated,
    planned,
  };
}

export async function processPaymentWithAllocation(
  prisma: any, invoiceNumber: string, paymentAmount: number, paymentType: "CUSTOMER_PAYMENT" | "VENDOR_PAYMENT",
  paymentMethod: string, reference: string, description?: string, paymentDate?: string,
  debitAccountId?: number, creditAccountId?: number, organizationId?: number
) {
  const orgId = requireOrgId(organizationId);
  const paymentAmountNum = parseFloat(paymentAmount.toString());
  const isCust = paymentType === "CUSTOMER_PAYMENT";

  return prisma.$transaction(
    async (tx: any) => {
      const invoice = await tx.invoice.findUnique({ where: invoiceKey(orgId, invoiceNumber), include: { customer: true, vendor: true } });
      if (!invoice) throw new Error("Invoice not found");
      if (isCust && !invoice.customerId) throw new Error("This invoice is not associated with a customer");
      if (!isCust && !invoice.vendorId) throw new Error("This invoice is not associated with a vendor");

      const current = await calculateInvoicePaymentStatus(tx, invoiceNumber, money(invoice.totalAmount), orgId, invoice.id);
      const remainingAmount = Math.max(0, current.remainingAmount);
      const amountForInvoice = Math.min(paymentAmountNum, remainingAmount);
      const overpaymentAmount = Math.max(0, paymentAmountNum - remainingAmount);

      const planned: PlannedAllocation[] =
        amountForInvoice > 0 ? [{ invoiceId: invoice.id, invoiceNumber: invoice.invoiceNumber, amount: amountForInvoice }] : [];

      let allocationResult: Awaited<ReturnType<typeof allocateExcessPayment>> | null = null;
      if (overpaymentAmount > 0.01) {
        allocationResult = await allocateExcessPayment(tx, invoice.customerId, invoice.vendorId, overpaymentAmount, invoiceNumber, reference, paymentType, paymentDate, orgId);
        planned.push(...(allocationResult.planned ?? []));
      }

      const baseDesc = description || `Payment for invoice ${invoiceNumber}`;
      const allocSuffix = allocationResult?.allocations.length
        ? ` | ALLOCATIONS:${allocationResult.allocations.map((a) => `${a.invoiceNumber}:${a.amount.toFixed(2)}`).join("|")}`
        : "";

      const payment = await tx.payment.create({
        data: {
          organizationId: orgId,
          transactionType: isCust ? "INCOME" : "EXPENSE",
          category: isCust ? "Customer Payment" : "Vendor Payment",
          date: paymentDate ? parseDateInputAsLocalDate(paymentDate) : new Date(),
          amount: paymentAmountNum,
          fromPartyType: isCust ? "CUSTOMER" : "US",
          fromCustomerId: isCust ? invoice.customerId : null,
          fromCustomer: isCust ? invoice.customer?.CompanyName || "" : "",
          toPartyType: isCust ? "US" : "VENDOR",
          toVendorId: isCust ? null : invoice.vendorId,
          toVendor: isCust ? "" : invoice.vendor?.CompanyName || "",
          mode: paymentMethod || "CASH",
          reference,
          invoice: invoiceNumber,
          description: `${baseDesc}${allocSuffix}`,
        },
      });

      if (paymentAmountNum > 0) {
        if (isCust) {
          await addCustomerTransaction(
            tx, invoice.customerId, "CREDIT", paymentAmountNum, baseDesc, reference, invoiceNumber, paymentDate, orgId,
            { paymentId: payment.id, invoiceId: invoice.id }
          );
        } else {
          await addVendorTransaction(
            tx, invoice.vendorId, "CREDIT", paymentAmountNum, baseDesc, reference, invoiceNumber, paymentDate, orgId,
            { paymentId: payment.id, invoiceId: invoice.id }
          );
        }
      }

      await persistAllocationsAndStatuses(tx, orgId, payment.id, planned);

      if (debitAccountId && creditAccountId) {
        await createJournalEntryForPaymentProcess(
          payment,
          { paymentAmount: paymentAmountNum, paymentType, description, paymentDate, debitAccountId, creditAccountId, reference },
          { id: invoice.id, invoiceNumber: invoice.invoiceNumber },
          orgId,
          tx
        );
      }

      const paymentStatus = await calculateInvoicePaymentStatus(tx, invoiceNumber, money(invoice.totalAmount), orgId, invoice.id);
      return { payment, invoice: { invoiceNumber: invoice.invoiceNumber, ...paymentStatus }, allocation: allocationResult };
    },
    { timeout: 30000, maxWait: 10000 }
  );
}

export async function calculateInvoicePaymentStatus(
  prisma: any, invoiceNumber: string, invoiceAmount: number, organizationId?: number, invoiceId?: number
) {
  const orgId = requireOrgId(organizationId);
  let resolvedId = invoiceId;
  let amount = money(invoiceAmount);

  if (resolvedId == null) {
    const invoice = await prisma.invoice.findUnique({ where: invoiceKey(orgId, invoiceNumber), select: { id: true, totalAmount: true } });
    if (!invoice) return { status: "Unpaid", totalPaid: 0, remainingAmount: amount, totalAmount: amount };
    resolvedId = invoice.id;
    amount = money(invoice.totalAmount);
  }

  const [allocationSum, directPayments] = await Promise.all([
    prisma.paymentAllocation.aggregate({ where: { organizationId: orgId, invoiceId: resolvedId }, _sum: { amount: true } }),
    prisma.payment.findMany({
      where: { organizationId: orgId, invoice: invoiceNumber },
      select: { amount: true, allocations: { select: { invoiceId: true, amount: true } } },
    }),
  ]);

  let totalPaid = round2(money(allocationSum._sum.amount || 0));
  for (const row of directPayments) totalPaid = round2(totalPaid + unallocatedDirectAmount(row, resolvedId!));

  const totalAmount = round2(amount);
  let remainingAmount = Math.max(0, round2(totalAmount - totalPaid));
  let status = "Unpaid";
  if (remainingAmount <= 0.009 && totalAmount > 0) {
    status = "Paid";
    remainingAmount = 0;
  } else if (totalPaid > 0.009) {
    status = "Partial";
  }

  return { status, totalPaid, remainingAmount, totalAmount };
}

/** Rebuilds PaymentAllocation rows for a payment and refreshes statuses for all affected invoices. */
export async function reallocatePaymentAcrossInvoices(prisma: any, organizationId: number, paymentId: number) {
  const orgId = requireOrgId(organizationId);
  const run = async (tx: any) => {
    const payment = await tx.payment.findFirst({
      where: { id: paymentId, organizationId: orgId },
      select: { id: true, amount: true, invoice: true, transactionType: true, fromCustomerId: true, toVendorId: true, reference: true, date: true },
    });
    if (!payment) return;

    const existingAllocs = await tx.paymentAllocation.findMany({ where: { organizationId: orgId, paymentId: payment.id }, select: { invoiceId: true } });
    const prevInvoiceIds = Array.from(new Set<number>(existingAllocs.map((a: { invoiceId: number }) => a.invoiceId)));
    if (existingAllocs.length > 0) await tx.paymentAllocation.deleteMany({ where: { organizationId: orgId, paymentId: payment.id } });

    if (prevInvoiceIds.length > 0) {
      const prevInvoices = await tx.invoice.findMany({ where: { organizationId: orgId, id: { in: prevInvoiceIds } }, select: { id: true, invoiceNumber: true, totalAmount: true } });
      for (const inv of prevInvoices) await refreshInvoiceStatus(tx, orgId, inv);
    }

    if (!payment.invoice) return;
    const primary = await tx.invoice.findUnique({
      where: invoiceKey(orgId, payment.invoice),
      select: { id: true, invoiceNumber: true, totalAmount: true, customerId: true, vendorId: true },
    });
    if (!primary) return;

    const payAmt = round2(money(payment.amount));
    if (payAmt <= 0) {
      await refreshInvoiceStatus(tx, orgId, primary);
      return;
    }

    const current = await calculateInvoicePaymentStatus(tx, primary.invoiceNumber, money(primary.totalAmount), orgId, primary.id);
    const amountForInvoice = round2(Math.min(payAmt, Math.max(0, current.remainingAmount)));
    const overpayment = round2(Math.max(0, payAmt - amountForInvoice));
    const planned: PlannedAllocation[] =
      amountForInvoice > 0 ? [{ invoiceId: primary.id, invoiceNumber: primary.invoiceNumber, amount: amountForInvoice }] : [];

    const paymentType: "CUSTOMER_PAYMENT" | "VENDOR_PAYMENT" | null =
      payment.transactionType === "INCOME" && (payment.fromCustomerId || primary.customerId)
        ? "CUSTOMER_PAYMENT"
        : payment.transactionType === "EXPENSE" && (payment.toVendorId || primary.vendorId)
          ? "VENDOR_PAYMENT"
          : null;

    if (overpayment > 0.01 && paymentType) {
      planned.push(
        ...(await planExcessAllocations(
          tx, orgId, paymentType,
          payment.fromCustomerId ?? primary.customerId,
          payment.toVendorId ?? primary.vendorId,
          primary.invoiceNumber, overpayment
        ))
      );
    }

    await persistAllocationsAndStatuses(tx, orgId, payment.id, planned);
    if (amountForInvoice === 0) await refreshInvoiceStatus(tx, orgId, primary);
  };

  return typeof prisma.$transaction === "function" ? prisma.$transaction(run, { timeout: 30000, maxWait: 10000 }) : run(prisma);
}
