import { createJournalEntryForPaymentProcess } from "@/lib/accounts/createJournalEntryForPaymentProcess";
import { addCustomerTransaction, addVendorTransaction } from "@/lib/server/ledger";
import { money, round2 } from "@/lib/core/format";
import {
  isCustomerCreditNoteReference,
  isVendorDebitNoteReference,
  parseDateInputAsLocalDate,
} from "@/lib/noteFormats";
import {
  assertTransition,
  EXCLUDED_INVOICE_STATUSES,
  INVOICE_STATUS_MACHINE,
  isValidState,
  OUTSTANDING_INVOICE_STATUSES,
} from "@/lib/stateMachines";

export type PlannedAllocation = { invoiceId: number; invoiceNumber: string; amount: number };

const OUTSTANDING_STATUSES = [...OUTSTANDING_INVOICE_STATUSES];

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

async function refreshInvoiceStatus(
  prisma: any,
  organizationId: number,
  inv: { id: number; invoiceNumber: string; totalAmount: unknown; status?: string | null }
) {
  const st = await calculateInvoicePaymentStatus(prisma, inv.invoiceNumber, money(inv.totalAmount), organizationId, inv.id);
  if (inv.status && isValidState(INVOICE_STATUS_MACHINE, inv.status)) {
    assertTransition(INVOICE_STATUS_MACHINE, inv.status, st.status, { allowSelf: true });
  }
  await prisma.invoice.update({ where: invoiceKey(organizationId, inv.invoiceNumber), data: { status: st.status } });
  return st;
}

async function batchRefreshInvoiceStatuses(
  prisma: any,
  organizationId: number,
  invRows: Array<{ id: number; invoiceNumber: string; totalAmount: unknown; profile?: string | null }>
) {
  if (invRows.length === 0) return;
  const statusMap = await calculateInvoicesPaymentStatuses(prisma, invRows, organizationId);
  const idsByStatus = new Map<string, number[]>();
  for (const inv of invRows) {
    const nextStatus = statusMap.get(inv.id)?.status;
    if (!nextStatus) continue;
    const list = idsByStatus.get(nextStatus) ?? [];
    list.push(inv.id);
    idsByStatus.set(nextStatus, list);
  }
  const invById = new Map(invRows.map((inv) => [inv.id, inv]));
  await Promise.all(
    Array.from(idsByStatus.entries()).map(([status, ids]) =>
      typeof prisma.invoice.updateMany === "function"
        ? prisma.invoice.updateMany({ where: { organizationId, id: { in: ids } }, data: { status } })
        : Promise.all(
            ids.map((id) => {
              const inv = invById.get(id);
              return inv
                ? prisma.invoice.update({ where: invoiceKey(organizationId, inv.invoiceNumber), data: { status } })
                : Promise.resolve();
            })
          )
    )
  );
}

async function persistAllocationsAndStatuses(prisma: any, organizationId: number, paymentId: number, items: PlannedAllocation[]) {
  const positive = items.filter((i) => i.amount > 0);
  if (positive.length > 0) {
    await prisma.paymentAllocation.createMany({
      data: positive.map((i) => ({ organizationId, paymentId, invoiceId: i.invoiceId, amount: i.amount })),
    });
  }
  const uniqueInvNums = Array.from(new Set(items.map((i) => i.invoiceNumber)));
  if (uniqueInvNums.length === 0) return;

  const invRows: Array<{ id: number; invoiceNumber: string; totalAmount: unknown; profile?: string | null }> =
    await prisma.invoice.findMany({
      where: { organizationId, invoiceNumber: { in: uniqueInvNums } },
      select: { id: true, totalAmount: true, invoiceNumber: true, profile: true },
    });
  await batchRefreshInvoiceStatuses(prisma, organizationId, invRows);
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

      let excessPlanned: PlannedAllocation[] = [];
      let allocationResult: {
        allocations: Array<{ invoiceNumber: string; amount: number; status: string }>;
        remainingUnallocated: number;
        totalAllocated: number;
        planned: PlannedAllocation[];
      } | null = null;
      if (overpaymentAmount > 0.01) {
        excessPlanned = await planExcessAllocations(
          tx, orgId, paymentType, invoice.customerId, invoice.vendorId, invoiceNumber, overpaymentAmount
        );
        const totalAllocated = round2(excessPlanned.reduce((s, p) => s + p.amount, 0));
        allocationResult = {
          allocations: excessPlanned.map((p) => ({ invoiceNumber: p.invoiceNumber, amount: p.amount, status: "" })),
          remainingUnallocated: Math.max(0, round2(overpaymentAmount - totalAllocated)),
          totalAllocated,
          planned: excessPlanned,
        };
        planned.push(...excessPlanned);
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
  prisma: any, invoiceNumber: string, invoiceAmount: number, organizationId?: number, invoiceId?: number, profile?: string
) {
  const orgId = requireOrgId(organizationId);
  let resolvedId = invoiceId;
  let resolvedProfile = profile;
  let amount = money(invoiceAmount);

  if (resolvedId == null) {
    const invoice = await prisma.invoice.findUnique({ where: invoiceKey(orgId, invoiceNumber), select: { id: true, totalAmount: true, profile: true } });
    if (!invoice) return { status: "Unpaid", totalPaid: 0, remainingAmount: amount, totalAmount: amount };
    resolvedId = invoice.id;
    resolvedProfile = resolvedProfile ?? invoice.profile;
    amount = money(invoice.totalAmount);
  }

  const txTypeFilter =
    resolvedProfile === "Vendor"
      ? { transactionType: "EXPENSE" }
      : resolvedProfile === "Customer"
        ? { transactionType: "INCOME" }
        : {};

  const [allocationSum, directPayments] = await Promise.all([
    prisma.paymentAllocation.aggregate({ where: { organizationId: orgId, invoiceId: resolvedId }, _sum: { amount: true } }),
    prisma.payment.findMany({
      where: { organizationId: orgId, invoice: invoiceNumber, ...txTypeFilter },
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

/**
 * Batched equivalent of calculateInvoicePaymentStatus using 2 queries
 * (paymentAllocation.groupBy + payment.findMany), honoring each invoice's
 * profile (Vendor -> EXPENSE, Customer -> INCOME) and unallocatedDirectAmount.
 */
export async function calculateInvoicesPaymentStatuses(
  prisma: any,
  invoices: Array<{ id: number; invoiceNumber: string; totalAmount: unknown; profile?: string | null }>,
  organizationId: number
): Promise<Map<number, { status: string; totalPaid: number; remainingAmount: number; totalAmount: number }>> {
  const orgId = requireOrgId(organizationId);
  const result = new Map<number, { status: string; totalPaid: number; remainingAmount: number; totalAmount: number }>();
  if (invoices.length === 0) return result;

  const invIds = invoices.map((i) => i.id);
  const invNumbers = Array.from(new Set(invoices.map((i) => i.invoiceNumber).filter(Boolean)));

  const [allocGroups, directPayments] = await Promise.all([
    prisma.paymentAllocation.groupBy({
      by: ["invoiceId"],
      where: { organizationId: orgId, invoiceId: { in: invIds } },
      _sum: { amount: true },
    }),
    invNumbers.length > 0
      ? prisma.payment.findMany({
          where: { organizationId: orgId, invoice: { in: invNumbers } },
          select: {
            invoice: true,
            transactionType: true,
            amount: true,
            allocations: { select: { invoiceId: true, amount: true } },
          },
        })
      : Promise.resolve([]),
  ]);

  const allocByInvId = new Map<number, number>();
  for (const row of allocGroups) {
    allocByInvId.set(row.invoiceId, round2(money(row._sum.amount || 0)));
  }

  const paymentsByInvNumber = new Map<string, Array<{ invoice: string | null; transactionType: string; amount: unknown; allocations?: Array<{ invoiceId: number; amount: unknown }> }>>();
  for (const row of directPayments) {
    if (!row.invoice) continue;
    const list = paymentsByInvNumber.get(row.invoice) ?? [];
    list.push(row);
    paymentsByInvNumber.set(row.invoice, list);
  }

  for (const inv of invoices) {
    let totalPaid = round2(allocByInvId.get(inv.id) ?? 0);
    const rows = paymentsByInvNumber.get(inv.invoiceNumber) ?? [];
    for (const row of rows) {
      if (inv.profile === "Vendor" && row.transactionType !== "EXPENSE") continue;
      if (inv.profile === "Customer" && row.transactionType !== "INCOME") continue;
      totalPaid = round2(totalPaid + unallocatedDirectAmount(row, inv.id));
    }

    const totalAmount = round2(money(inv.totalAmount));
    let remainingAmount = Math.max(0, round2(totalAmount - totalPaid));
    let status = "Unpaid";
    if (remainingAmount <= 0.009 && totalAmount > 0) {
      status = "Paid";
      remainingAmount = 0;
    } else if (totalPaid > 0.009) {
      status = "Partial";
    }

    result.set(inv.id, { status, totalPaid, remainingAmount, totalAmount });
  }

  return result;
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
      const prevInvoices = await tx.invoice.findMany({ where: { organizationId: orgId, id: { in: prevInvoiceIds } }, select: { id: true, invoiceNumber: true, totalAmount: true, profile: true } });
      await batchRefreshInvoiceStatuses(tx, orgId, prevInvoices);
    }

    if (!payment.invoice) return;
    const primary = await tx.invoice.findUnique({
      where: invoiceKey(orgId, payment.invoice),
      select: { id: true, invoiceNumber: true, totalAmount: true, customerId: true, vendorId: true, status: true },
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

// ─── Party-Wide FIFO Reallocation & Auto-Credit Application ──────────────────

export type FifoInvoiceInput = {
  id: number;
  invoiceNumber: string;
  totalAmount: number;
  status: string;
  effectiveDate: Date;
  shipmentId?: number | null;
};

export type FifoPaymentInput = {
  id: number;
  amount: number;
  date: Date;
};

export type FifoAllocationRow = {
  paymentId: number;
  invoiceId: number;
  amount: number;
};

export type FifoInvoiceUpdate = {
  id: number;
  invoiceNumber: string;
  shipmentId: number | null;
  oldStatus: string;
  newStatus: string;
  paidAmount: number;
  remainingAmount: number;
};

/** Pure FIFO allocation planner across all invoices and payments for a single party. */
export function planPartyFifoReallocation(
  invoices: FifoInvoiceInput[],
  payments: FifoPaymentInput[]
) {
  const sortedInvoices = [...invoices].sort((a, b) => {
    const diff = a.effectiveDate.getTime() - b.effectiveDate.getTime();
    return diff !== 0 ? diff : a.id - b.id;
  });
  const sortedPayments = [...payments].sort((a, b) => {
    const diff = a.date.getTime() - b.date.getTime();
    return diff !== 0 ? diff : a.id - b.id;
  });

  const remainingByInv = new Map<number, number>();
  const paidByInv = new Map<number, number>();
  for (const inv of sortedInvoices) {
    remainingByInv.set(inv.id, Math.max(0, round2(money(inv.totalAmount))));
    paidByInv.set(inv.id, 0);
  }

  const allocations: FifoAllocationRow[] = [];
  let invIdx = 0;
  let unallocatedCredit = 0;
  let totalPayments = 0;

  for (const pay of sortedPayments) {
    let left = Math.max(0, round2(money(pay.amount)));
    totalPayments = round2(totalPayments + left);
    if (left <= 0.009) continue;

    while (left > 0.009 && invIdx < sortedInvoices.length) {
      const inv = sortedInvoices[invIdx];
      const due = remainingByInv.get(inv.id) ?? 0;
      if (due <= 0.009) {
        invIdx++;
        continue;
      }
      const applied = round2(Math.min(left, due));
      if (applied > 0.009) {
        allocations.push({ paymentId: pay.id, invoiceId: inv.id, amount: applied });
        paidByInv.set(inv.id, round2((paidByInv.get(inv.id) ?? 0) + applied));
        const nextDue = Math.max(0, round2(due - applied));
        remainingByInv.set(inv.id, nextDue);
        left = Math.max(0, round2(left - applied));
        if (nextDue <= 0.009) invIdx++;
      } else {
        break;
      }
    }

    if (left > 0.009) {
      unallocatedCredit = round2(unallocatedCredit + left);
    }
  }

  let paidCount = 0;
  let partialCount = 0;
  let unpaidCount = 0;
  let statusChangedCount = 0;
  let totalInvoiced = 0;

  const invoiceUpdates: FifoInvoiceUpdate[] = sortedInvoices.map((inv) => {
    const totalAmt = Math.max(0, round2(money(inv.totalAmount)));
    totalInvoiced = round2(totalInvoiced + totalAmt);
    const paidAmount = round2(paidByInv.get(inv.id) ?? 0);
    let remainingAmount = Math.max(0, round2(totalAmt - paidAmount));

    let newStatus: string;
    if (remainingAmount <= 0.009 && totalAmt > 0) {
      newStatus = "Paid";
      remainingAmount = 0;
      paidCount++;
    } else if (paidAmount > 0.009) {
      newStatus = "Partial";
      partialCount++;
    } else if (inv.status === "Overdue") {
      newStatus = "Overdue";
      unpaidCount++;
    } else {
      newStatus = "Unpaid";
      unpaidCount++;
    }

    if (inv.status !== newStatus) statusChangedCount++;
    return {
      id: inv.id,
      invoiceNumber: inv.invoiceNumber,
      shipmentId: inv.shipmentId ?? null,
      oldStatus: inv.status,
      newStatus,
      paidAmount,
      remainingAmount,
    };
  });

  return {
    allocations,
    invoiceUpdates,
    summary: {
      invoicesEvaluated: sortedInvoices.length,
      paymentsApplied: sortedPayments.length,
      allocationsCreated: allocations.length,
      paidCount,
      partialCount,
      unpaidCount,
      statusChangedCount,
      totalInvoiced,
      totalPayments,
      unallocatedCredit,
    },
  };
}

/**
 * Rebuilds PaymentAllocation rows and Invoice statuses for a single vendor or customer
 * strictly FIFO from real payments. Never mutates Payments, Ledger rows, or Journal Entries.
 */
export async function syncPartyInvoiceStatuses(
  prisma: any,
  organizationId: number,
  partyType: "vendor" | "customer",
  partyId: number
) {
  const orgId = requireOrgId(organizationId);
  const isVendor = partyType === "vendor";

  const [rawInvoices, rawPayments] = await Promise.all([
    prisma.invoice.findMany({
      where: isVendor
        ? { organizationId: orgId, vendorId: partyId, profile: "Vendor", status: { notIn: [...EXCLUDED_INVOICE_STATUSES] } }
        : { organizationId: orgId, customerId: partyId, profile: "Customer", status: { notIn: [...EXCLUDED_INVOICE_STATUSES] } },
      select: {
        id: true,
        invoiceNumber: true,
        totalAmount: true,
        status: true,
        invoiceDate: true,
        shipmentId: true,
        shipment: isVendor
          ? { select: { shipmentDate: true, cosPending: true } }
          : { select: { shipmentDate: true } },
      },
    }),
    prisma.payment.findMany({
      where: isVendor
        ? { organizationId: orgId, transactionType: "EXPENSE", toVendorId: partyId }
        : { organizationId: orgId, transactionType: "INCOME", fromCustomerId: partyId },
      select: { id: true, amount: true, date: true, reference: true },
    }),
  ]);

  const invoices: FifoInvoiceInput[] = rawInvoices
    .filter((inv: any) => money(inv.totalAmount) > 0 && (!isVendor || inv.shipment?.cosPending !== true))
    .map((inv: any) => ({
      id: inv.id,
      invoiceNumber: inv.invoiceNumber,
      totalAmount: money(inv.totalAmount),
      status: inv.status,
      effectiveDate: new Date(inv.shipment?.shipmentDate ?? inv.invoiceDate),
      shipmentId: inv.shipmentId ?? null,
    }));

  const payments: FifoPaymentInput[] = rawPayments
    .filter(
      (p: any) =>
        money(p.amount) > 0 &&
        !(isVendor ? isVendorDebitNoteReference(p.reference) : isCustomerCreditNoteReference(p.reference))
    )
    .map((p: any) => ({
      id: p.id,
      amount: money(p.amount),
      date: new Date(p.date),
    }));

  const plan = planPartyFifoReallocation(invoices, payments);
  const paymentIds = payments.map((p) => p.id);
  const invoiceIds = invoices.map((i) => i.id);

  const applyTx = async (tx: any) => {
    if (paymentIds.length > 0 && invoiceIds.length > 0) {
      await tx.paymentAllocation.deleteMany({
        where: {
          organizationId: orgId,
          OR: [{ paymentId: { in: paymentIds } }, { invoiceId: { in: invoiceIds } }],
        },
      });
    } else if (paymentIds.length > 0) {
      await tx.paymentAllocation.deleteMany({
        where: { organizationId: orgId, paymentId: { in: paymentIds } },
      });
    } else if (invoiceIds.length > 0) {
      await tx.paymentAllocation.deleteMany({
        where: { organizationId: orgId, invoiceId: { in: invoiceIds } },
      });
    }

    const CHUNK = 500;
    for (let i = 0; i < plan.allocations.length; i += CHUNK) {
      const slice = plan.allocations.slice(i, i + CHUNK);
      await tx.paymentAllocation.createMany({
        data: slice.map((a) => ({
          organizationId: orgId,
          paymentId: a.paymentId,
          invoiceId: a.invoiceId,
          amount: a.amount,
        })),
      });
    }

    const invIdsByStatus = new Map<string, number[]>();
    const shipIdsByStatus = new Map<string, number[]>();
    for (const upd of plan.invoiceUpdates) {
      if (upd.oldStatus === upd.newStatus) continue;
      const list = invIdsByStatus.get(upd.newStatus) ?? [];
      list.push(upd.id);
      invIdsByStatus.set(upd.newStatus, list);

      if (!isVendor && upd.shipmentId != null) {
        const sList = shipIdsByStatus.get(upd.newStatus) ?? [];
        sList.push(upd.shipmentId);
        shipIdsByStatus.set(upd.newStatus, sList);
      }
    }

    for (const [status, ids] of invIdsByStatus.entries()) {
      await tx.invoice.updateMany({
        where: { organizationId: orgId, id: { in: ids } },
        data: { status },
      });
    }
    if (!isVendor) {
      for (const [status, sIds] of shipIdsByStatus.entries()) {
        await tx.shipment.updateMany({
          where: { organizationId: orgId, id: { in: sIds } },
          data: { invoiceStatus: status },
        });
      }
    }
  };

  if (typeof prisma.$transaction === "function") {
    await prisma.$transaction(applyTx, { timeout: 60000, maxWait: 15000 });
  } else {
    await applyTx(prisma);
  }

  return { partyType, partyId, ...plan.summary };
}

/** Runs FIFO invoice status sync across all vendors and/or customers with active invoices. */
export async function syncAllPartyInvoiceStatuses(
  prisma: any,
  organizationId: number,
  scope: "vendor" | "customer" | "all" = "all"
) {
  const orgId = requireOrgId(organizationId);
  const details: Array<Awaited<ReturnType<typeof syncPartyInvoiceStatuses>>> = [];

  if (scope === "vendor" || scope === "all") {
    const groups = await prisma.invoice.groupBy({
      by: ["vendorId"],
      where: { organizationId: orgId, profile: "Vendor", vendorId: { not: null }, status: { not: "Cancelled" } },
    });
    for (const g of groups) {
      if (g.vendorId != null) {
        details.push(await syncPartyInvoiceStatuses(prisma, orgId, "vendor", g.vendorId));
      }
    }
  }

  if (scope === "customer" || scope === "all") {
    const groups = await prisma.invoice.groupBy({
      by: ["customerId"],
      where: { organizationId: orgId, profile: "Customer", customerId: { not: null }, status: { not: "Cancelled" } },
    });
    for (const g of groups) {
      if (g.customerId != null) {
        details.push(await syncPartyInvoiceStatuses(prisma, orgId, "customer", g.customerId));
      }
    }
  }

  return {
    partiesSynced: details.length,
    invoicesUpdated: details.reduce((s, d) => s + d.statusChangedCount, 0),
    allocationsCreated: details.reduce((s, d) => s + d.allocationsCreated, 0),
    paidCount: details.reduce((s, d) => s + d.paidCount, 0),
    partialCount: details.reduce((s, d) => s + d.partialCount, 0),
    unpaidCount: details.reduce((s, d) => s + d.unpaidCount, 0),
    details,
  };
}

/**
 * Applies any existing unallocated party payments (advance / earlier lump-sum credit)
 * to a newly created or newly priced invoice inside an active transaction.
 */
export async function applyUnallocatedPartyCreditToInvoice(
  tx: any,
  organizationId: number,
  partyType: "vendor" | "customer",
  partyId: number,
  invoice: { id: number; invoiceNumber: string; totalAmount: number; shipmentId?: number | null }
) {
  const orgId = requireOrgId(organizationId);
  const totalAmount = round2(money(invoice.totalAmount));
  if (totalAmount <= 0.009) return { appliedAmount: 0, status: "Unpaid" };

  const isVendor = partyType === "vendor";
  const profile = isVendor ? "Vendor" : "Customer";
  const current = await calculateInvoicePaymentStatus(
    tx, invoice.invoiceNumber, totalAmount, orgId, invoice.id, profile
  );
  let remaining = round2(Math.max(0, current.remainingAmount));
  if (remaining <= 0.009) return { appliedAmount: 0, status: current.status };

  const payments = await tx.payment.findMany({
    where: isVendor
      ? { organizationId: orgId, transactionType: "EXPENSE", toVendorId: partyId }
      : { organizationId: orgId, transactionType: "INCOME", fromCustomerId: partyId },
    orderBy: [{ date: "asc" }, { id: "asc" }],
    select: {
      id: true,
      amount: true,
      reference: true,
      allocations: { select: { amount: true } },
    },
  });

  const rowsToCreate: Array<{ organizationId: number; paymentId: number; invoiceId: number; amount: number }> = [];
  let appliedAmount = 0;

  for (const p of payments) {
    if (remaining <= 0.009) break;
    if (isVendor ? isVendorDebitNoteReference(p.reference) : isCustomerCreditNoteReference(p.reference)) continue;
    const allocatedSum = (p.allocations ?? []).reduce((s: number, a: any) => s + money(a.amount), 0);
    const unallocated = round2(Math.max(0, money(p.amount) - allocatedSum));
    if (unallocated <= 0.009) continue;

    const take = round2(Math.min(remaining, unallocated));
    if (take <= 0.009) continue;
    rowsToCreate.push({ organizationId: orgId, paymentId: p.id, invoiceId: invoice.id, amount: take });
    appliedAmount = round2(appliedAmount + take);
    remaining = round2(Math.max(0, remaining - take));
  }

  if (rowsToCreate.length === 0 || appliedAmount <= 0.009) {
    return { appliedAmount: 0, status: current.status };
  }

  await tx.paymentAllocation.createMany({ data: rowsToCreate });
  const next = await calculateInvoicePaymentStatus(
    tx, invoice.invoiceNumber, totalAmount, orgId, invoice.id, profile
  );
  await tx.invoice.update({
    where: { id: invoice.id },
    data: { status: next.status },
  });
  if (!isVendor && invoice.shipmentId != null) {
    await tx.shipment.update({
      where: { id: invoice.shipmentId },
      data: { invoiceStatus: next.status },
    });
  }

  return { appliedAmount, status: next.status };
}
