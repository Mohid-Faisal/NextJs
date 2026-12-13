import { createJournalEntryForPaymentProcess } from "@/lib/accounts/createJournalEntryForPaymentProcess";
import {
  addCustomerTransaction,
  addVendorTransaction,
} from "@/lib/server/ledger";
import { money } from "@/lib/money";
import { parseDateInputAsLocalDate } from "@/lib/noteFormats";

export type PlannedAllocation = {
  invoiceId: number;
  invoiceNumber: string;
  amount: number;
};

const OUTSTANDING_STATUSES = ["Unpaid", "Partial", "Overdue", "Pending"];

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * FIFO split of an excess amount across outstanding invoices.
 * Pure function — no DB writes. One Payment still records the full cash
 * amount; these rows are how that cash is applied per invoice.
 */
export function planFifoAllocations(
  invoices: Array<{ id: number; invoiceNumber: string; totalAmount: number }>,
  paidById: Map<number, number>,
  excessAmount: number
): PlannedAllocation[] {
  const out: PlannedAllocation[] = [];
  let remaining = round2(excessAmount);
  for (const invoice of invoices) {
    if (remaining <= 0.009) break;
    const alreadyPaid = round2(paidById.get(invoice.id) ?? 0);
    const due = Math.max(0, round2(money(invoice.totalAmount) - alreadyPaid));
    if (due <= 0.009) continue;
    const amount = round2(Math.min(remaining, due));
    if (amount <= 0) continue;
    out.push({
      invoiceId: invoice.id,
      invoiceNumber: invoice.invoiceNumber,
      amount,
    });
    remaining = round2(remaining - amount);
  }
  return out;
}

function requireOrgId(organizationId: number | undefined | null): number {
  if (organizationId == null || !Number.isFinite(organizationId)) {
    throw new Error("organizationId is required for invoice payment operations");
  }
  return organizationId;
}

function invoiceWhere(organizationId: number, invoiceNumber: string) {
  return {
    organizationId_invoiceNumber: { organizationId, invoiceNumber },
  };
}

async function paidTotalsForInvoices(
  prisma: any,
  organizationId: number,
  invoices: Array<{ id: number; invoiceNumber: string }>,
  transactionType: "INCOME" | "EXPENSE"
): Promise<Map<number, number>> {
  const totals = new Map<number, number>();
  if (invoices.length === 0) return totals;
  for (const inv of invoices) totals.set(inv.id, 0);

  const ids = invoices.map((i) => i.id);
  const allocRows = await prisma.paymentAllocation.groupBy({
    by: ["invoiceId"],
    where: { organizationId, invoiceId: { in: ids } },
    _sum: { amount: true },
  });
  for (const row of allocRows) {
    totals.set(row.invoiceId, round2(money(row._sum.amount ?? 0)));
  }

  const numbers = invoices.map((i) => i.invoiceNumber);
  const directPayments = await prisma.payment.findMany({
    where: {
      organizationId,
      transactionType,
      invoice: { in: numbers },
    },
    select: {
      invoice: true,
      amount: true,
      allocations: { select: { invoiceId: true, amount: true } },
    },
  });
  const numberToId = new Map(invoices.map((i) => [i.invoiceNumber, i.id]));
  for (const row of directPayments) {
    const id = row.invoice ? numberToId.get(row.invoice) : undefined;
    if (id == null) continue;
    const allocs: Array<{ invoiceId: number; amount: unknown }> = row.allocations ?? [];
    // If this payment already has an allocation row for this invoice, it is included in allocRows.
    if (allocs.some((a) => a.invoiceId === id)) continue;
    const allocatedElsewhere = allocs.reduce((s, a) => s + money(a.amount ?? 0), 0);
    const unallocated = Math.max(0, round2(money(row.amount ?? 0) - allocatedElsewhere));
    if (unallocated > 0) {
      totals.set(id, round2((totals.get(id) ?? 0) + unallocated));
    }
  }
  return totals;
}

async function persistAllocationsAndStatuses(
  prisma: any,
  organizationId: number,
  paymentId: number,
  items: PlannedAllocation[]
) {
  const positive = items.filter((i) => i.amount > 0);
  if (positive.length > 0) {
    await prisma.paymentAllocation.createMany({
      data: positive.map((i) => ({
        organizationId,
        paymentId,
        invoiceId: i.invoiceId,
        amount: i.amount,
      })),
    });
  }

  const seen = new Set<string>();
  for (const item of items) {
    if (seen.has(item.invoiceNumber)) continue;
    seen.add(item.invoiceNumber);
    const invoice = await prisma.invoice.findUnique({
      where: invoiceWhere(organizationId, item.invoiceNumber),
      select: { id: true, totalAmount: true, invoiceNumber: true },
    });
    if (!invoice) continue;
    const paymentStatus = await calculateInvoicePaymentStatus(
      prisma,
      invoice.invoiceNumber,
      money(invoice.totalAmount),
      organizationId,
      invoice.id
    );
    await prisma.invoice.update({
      where: invoiceWhere(organizationId, invoice.invoiceNumber),
      data: { status: paymentStatus.status },
    });
  }
}

async function loadOutstandingInvoices(
  prisma: any,
  organizationId: number,
  paymentType: "CUSTOMER_PAYMENT" | "VENDOR_PAYMENT",
  customerId: number | null,
  vendorId: number | null,
  originalInvoiceNumber: string
) {
  if (paymentType === "CUSTOMER_PAYMENT" && customerId == null) return [];
  if (paymentType === "VENDOR_PAYMENT" && vendorId == null) return [];

  const where =
    paymentType === "CUSTOMER_PAYMENT"
      ? {
          organizationId,
          customerId,
          status: { in: OUTSTANDING_STATUSES },
          invoiceNumber: { not: originalInvoiceNumber },
        }
      : {
          organizationId,
          vendorId,
          status: { in: OUTSTANDING_STATUSES },
          invoiceNumber: { not: originalInvoiceNumber },
        };

  const outstanding = await prisma.invoice.findMany({
    where,
    include: {
      shipment: { select: { shipmentDate: true } },
    },
  });

  outstanding.sort((a: any, b: any) => {
    const dateA = a.shipment?.shipmentDate || a.invoiceDate;
    const dateB = b.shipment?.shipmentDate || b.invoiceDate;
    return new Date(dateA).getTime() - new Date(dateB).getTime();
  });

  return outstanding as Array<{
    id: number;
    invoiceNumber: string;
    totalAmount: number;
    invoiceDate: Date;
  }>;
}

export async function allocateExcessPayment(
  prisma: any,
  customerId: number | null,
  vendorId: number | null,
  excessAmount: number,
  originalInvoiceNumber: string,
  paymentReference: string,
  paymentType: "CUSTOMER_PAYMENT" | "VENDOR_PAYMENT",
  _paymentDate?: string | Date,
  organizationId?: number,
  paymentId?: number
) {
  const orgId = requireOrgId(organizationId);
  const outstanding = await loadOutstandingInvoices(
    prisma,
    orgId,
    paymentType,
    customerId,
    vendorId,
    originalInvoiceNumber
  );
  const paidById = await paidTotalsForInvoices(
    prisma,
    orgId,
    outstanding,
    paymentType === "CUSTOMER_PAYMENT" ? "INCOME" : "EXPENSE"
  );
  const planned = planFifoAllocations(
    outstanding.map((inv) => ({
      id: inv.id,
      invoiceNumber: inv.invoiceNumber,
      totalAmount: money(inv.totalAmount),
    })),
    paidById,
    excessAmount
  );

  let resolvedPaymentId = paymentId;
  if (resolvedPaymentId == null && paymentReference) {
    const existing = await prisma.payment.findFirst({
      where: { organizationId: orgId, reference: paymentReference },
      select: { id: true },
    });
    resolvedPaymentId = existing?.id;
  }

  if (resolvedPaymentId != null) {
    await persistAllocationsAndStatuses(
      prisma,
      orgId,
      resolvedPaymentId,
      planned
    );
  }

  const allocated = planned.reduce((s, p) => s + p.amount, 0);
  return {
    allocations: planned.map((p) => ({
      invoiceNumber: p.invoiceNumber,
      amount: p.amount,
      status: "",
    })),
    remainingUnallocated: Math.max(0, excessAmount - allocated),
    totalAllocated: allocated,
    planned,
  };
}

export async function processPaymentWithAllocation(
  prisma: any,
  invoiceNumber: string,
  paymentAmount: number,
  paymentType: "CUSTOMER_PAYMENT" | "VENDOR_PAYMENT",
  paymentMethod: string,
  reference: string,
  description?: string,
  paymentDate?: string,
  debitAccountId?: number,
  creditAccountId?: number,
  organizationId?: number
) {
  const orgId = requireOrgId(organizationId);
  const paymentAmountNum = parseFloat(paymentAmount.toString());

  return prisma.$transaction(
    async (tx: any) => {
      const invoice = await tx.invoice.findUnique({
        where: invoiceWhere(orgId, invoiceNumber),
        include: { customer: true, vendor: true },
      });
      if (!invoice) {
        throw new Error("Invoice not found");
      }

      const current = await calculateInvoicePaymentStatus(
        tx,
        invoiceNumber,
        money(invoice.totalAmount),
        orgId,
        invoice.id
      );
      const remainingAmount = Math.max(0, current.remainingAmount);
      const amountForInvoice = Math.min(paymentAmountNum, remainingAmount);
      const overpaymentAmount = Math.max(0, paymentAmountNum - remainingAmount);
      const OVERPAY_THRESHOLD = 0.01;

      const planned: PlannedAllocation[] = [];
      if (amountForInvoice > 0) {
        planned.push({
          invoiceId: invoice.id,
          invoiceNumber: invoice.invoiceNumber,
          amount: amountForInvoice,
        });
      }

      let allocationResult: Awaited<ReturnType<typeof allocateExcessPayment>> | null =
        null;
      if (overpaymentAmount > OVERPAY_THRESHOLD) {
        if (paymentType === "CUSTOMER_PAYMENT" && !invoice.customerId) {
          throw new Error("This invoice is not associated with a customer");
        }
        if (paymentType === "VENDOR_PAYMENT" && !invoice.vendorId) {
          throw new Error("This invoice is not associated with a vendor");
        }
        allocationResult = await allocateExcessPayment(
          tx,
          invoice.customerId,
          invoice.vendorId,
          overpaymentAmount,
          invoiceNumber,
          reference,
          paymentType,
          paymentDate,
          orgId
        );
        planned.push(...(allocationResult.planned ?? []));
      }

      if (paymentType === "CUSTOMER_PAYMENT") {
        if (!invoice.customerId) {
          throw new Error("This invoice is not associated with a customer");
        }
        if (paymentAmountNum > 0) {
          await addCustomerTransaction(
            tx,
            invoice.customerId,
            "CREDIT",
            paymentAmountNum,
            description || `Payment for invoice ${invoiceNumber}`,
            reference,
            invoiceNumber,
            paymentDate,
            orgId
          );
        }
      } else {
        if (!invoice.vendorId) {
          throw new Error("This invoice is not associated with a vendor");
        }
        if (paymentAmountNum > 0) {
          await addVendorTransaction(
            tx,
            invoice.vendorId,
            "CREDIT",
            paymentAmountNum,
            description || `Payment for invoice ${invoiceNumber}`,
            reference,
            invoiceNumber,
            paymentDate,
            orgId
          );
        }
      }

      let paymentDescription = description || `Payment for invoice ${invoiceNumber}`;
      if (allocationResult && allocationResult.allocations.length > 0) {
        const allocationDetails = allocationResult.allocations
          .map((alloc) => `${alloc.invoiceNumber}:${alloc.amount.toFixed(2)}`)
          .join("|");
        paymentDescription += ` | ALLOCATIONS:${allocationDetails}`;
      }

      const payment = await tx.payment.create({
        data: {
          organizationId: orgId,
          transactionType: paymentType === "CUSTOMER_PAYMENT" ? "INCOME" : "EXPENSE",
          category:
            paymentType === "CUSTOMER_PAYMENT"
              ? "Customer Payment"
              : "Vendor Payment",
          date: paymentDate ? parseDateInputAsLocalDate(paymentDate) : new Date(),
          amount: paymentAmountNum,
          fromPartyType: paymentType === "CUSTOMER_PAYMENT" ? "CUSTOMER" : "US",
          fromCustomerId:
            paymentType === "CUSTOMER_PAYMENT" ? invoice.customerId : null,
          fromCustomer:
            paymentType === "CUSTOMER_PAYMENT"
              ? invoice.customer?.CompanyName || ""
              : "",
          toPartyType: paymentType === "CUSTOMER_PAYMENT" ? "US" : "VENDOR",
          toVendorId: paymentType === "VENDOR_PAYMENT" ? invoice.vendorId : null,
          toVendor:
            paymentType === "VENDOR_PAYMENT"
              ? invoice.vendor?.CompanyName || ""
              : "",
          mode: paymentMethod || "CASH",
          reference,
          invoice: invoiceNumber,
          description: paymentDescription,
        },
      });

      await persistAllocationsAndStatuses(tx, orgId, payment.id, planned);

      if (debitAccountId && creditAccountId) {
        await createJournalEntryForPaymentProcess(
          payment,
          {
            paymentAmount: paymentAmountNum,
            paymentType,
            description,
            paymentDate,
            debitAccountId,
            creditAccountId,
            reference,
          },
          { invoiceNumber: invoice.invoiceNumber },
          orgId,
          tx
        );
      }

      const paymentStatus = await calculateInvoicePaymentStatus(
        tx,
        invoiceNumber,
        money(invoice.totalAmount),
        orgId,
        invoice.id
      );

      return {
        payment,
        invoice: {
          invoiceNumber: invoice.invoiceNumber,
          status: paymentStatus.status,
          totalPaid: paymentStatus.totalPaid,
          remainingAmount: paymentStatus.remainingAmount,
          totalAmount: paymentStatus.totalAmount,
        },
        allocation: allocationResult,
      };
    },
    { timeout: 30000, maxWait: 10000 }
  );
}

export async function calculateInvoicePaymentStatus(
  prisma: any,
  invoiceNumber: string,
  invoiceAmount: number,
  organizationId?: number,
  invoiceId?: number
) {
  const orgId = requireOrgId(organizationId);
  let resolvedId = invoiceId;
  let amount = money(invoiceAmount);

  if (resolvedId == null) {
    const invoice = await prisma.invoice.findUnique({
      where: invoiceWhere(orgId, invoiceNumber),
      select: { id: true, totalAmount: true },
    });
    if (!invoice) {
      return {
        status: "Unpaid",
        totalPaid: 0,
        remainingAmount: amount,
        totalAmount: amount,
      };
    }
    resolvedId = invoice.id;
    amount = money(invoice.totalAmount);
  }

  const allocationSum = await prisma.paymentAllocation.aggregate({
    where: { organizationId: orgId, invoiceId: resolvedId },
    _sum: { amount: true },
  });
  let totalPaid = round2(money(allocationSum._sum.amount || 0));

  const directPayments = await prisma.payment.findMany({
    where: {
      organizationId: orgId,
      invoice: invoiceNumber,
    },
    select: {
      amount: true,
      allocations: { select: { invoiceId: true, amount: true } },
    },
  });
  for (const row of directPayments) {
    const allocs: Array<{ invoiceId: number; amount: unknown }> = row.allocations ?? [];
    if (allocs.some((a) => a.invoiceId === resolvedId)) continue;
    const allocatedElsewhere = allocs.reduce((s, a) => s + money(a.amount || 0), 0);
    const unallocated = Math.max(0, round2(money(row.amount || 0) - allocatedElsewhere));
    totalPaid = round2(totalPaid + unallocated);
  }

  const amountRounded = round2(amount);
  let remainingAmount = Math.max(0, round2(amountRounded - totalPaid));
  let status = "Unpaid";
  if (remainingAmount <= 0.009 && amountRounded > 0) {
    status = "Paid";
    remainingAmount = 0;
  } else if (totalPaid > 0.009) {
    status = "Partial";
  }

  return {
    status,
    totalPaid,
    remainingAmount,
    totalAmount: amountRounded,
  };
}

/**
 * Rebuilds PaymentAllocation rows for a payment (e.g. after editing payment amount)
 * and refreshes statuses for all affected invoices (both customer and vendor).
 */
export async function reallocatePaymentAcrossInvoices(
  prisma: any,
  organizationId: number,
  paymentId: number
) {
  const orgId = requireOrgId(organizationId);

  const run = async (tx: any) => {
    const payment = await tx.payment.findFirst({
      where: { id: paymentId, organizationId: orgId },
      select: {
        id: true,
        amount: true,
        invoice: true,
        transactionType: true,
        fromCustomerId: true,
        toVendorId: true,
        reference: true,
        date: true,
      },
    });
    if (!payment) return;

    const existingAllocs = await tx.paymentAllocation.findMany({
      where: { organizationId: orgId, paymentId: payment.id },
      select: { invoiceId: true },
    });
    const prevInvoiceIds = Array.from(
      new Set<number>(existingAllocs.map((a: { invoiceId: number }) => a.invoiceId))
    );

    if (existingAllocs.length > 0) {
      await tx.paymentAllocation.deleteMany({
        where: { organizationId: orgId, paymentId: payment.id },
      });
    }

    // Refresh previously allocated invoices so their due amounts are up to date before re-allocating
    if (prevInvoiceIds.length > 0) {
      const prevInvoices = await tx.invoice.findMany({
        where: { organizationId: orgId, id: { in: prevInvoiceIds } },
        select: { id: true, invoiceNumber: true, totalAmount: true },
      });
      for (const inv of prevInvoices) {
        const st = await calculateInvoicePaymentStatus(
          tx,
          inv.invoiceNumber,
          money(inv.totalAmount),
          orgId,
          inv.id
        );
        await tx.invoice.update({
          where: { id: inv.id },
          data: { status: st.status },
        });
      }
    }

    if (!payment.invoice) return;

    const primaryInvoice = await tx.invoice.findUnique({
      where: invoiceWhere(orgId, payment.invoice),
      select: {
        id: true,
        invoiceNumber: true,
        totalAmount: true,
        customerId: true,
        vendorId: true,
      },
    });
    if (!primaryInvoice) return;

    const paymentAmountNum = round2(money(payment.amount));
    if (paymentAmountNum <= 0) {
      const st = await calculateInvoicePaymentStatus(
        tx,
        primaryInvoice.invoiceNumber,
        money(primaryInvoice.totalAmount),
        orgId,
        primaryInvoice.id
      );
      await tx.invoice.update({
        where: { id: primaryInvoice.id },
        data: { status: st.status },
      });
      return;
    }

    const current = await calculateInvoicePaymentStatus(
      tx,
      primaryInvoice.invoiceNumber,
      money(primaryInvoice.totalAmount),
      orgId,
      primaryInvoice.id
    );
    const remainingAmount = Math.max(0, current.remainingAmount);
    const amountForInvoice = round2(Math.min(paymentAmountNum, remainingAmount));
    const overpaymentAmount = round2(Math.max(0, paymentAmountNum - amountForInvoice));

    const planned: PlannedAllocation[] = [];
    if (amountForInvoice > 0) {
      planned.push({
        invoiceId: primaryInvoice.id,
        invoiceNumber: primaryInvoice.invoiceNumber,
        amount: amountForInvoice,
      });
    }

    const paymentType: "CUSTOMER_PAYMENT" | "VENDOR_PAYMENT" | null =
      payment.transactionType === "INCOME" && (payment.fromCustomerId || primaryInvoice.customerId)
        ? "CUSTOMER_PAYMENT"
        : payment.transactionType === "EXPENSE" && (payment.toVendorId || primaryInvoice.vendorId)
        ? "VENDOR_PAYMENT"
        : null;

    if (overpaymentAmount > 0.01 && paymentType) {
      const customerId = payment.fromCustomerId ?? primaryInvoice.customerId;
      const vendorId = payment.toVendorId ?? primaryInvoice.vendorId;
      const outstanding = await loadOutstandingInvoices(
        tx,
        orgId,
        paymentType,
        customerId,
        vendorId,
        primaryInvoice.invoiceNumber
      );
      const paidById = await paidTotalsForInvoices(
        tx,
        orgId,
        outstanding,
        paymentType === "CUSTOMER_PAYMENT" ? "INCOME" : "EXPENSE"
      );
      const excessPlanned = planFifoAllocations(
        outstanding.map((inv) => ({
          id: inv.id,
          invoiceNumber: inv.invoiceNumber,
          totalAmount: money(inv.totalAmount),
        })),
        paidById,
        overpaymentAmount
      );
      planned.push(...excessPlanned);
    }

    await persistAllocationsAndStatuses(tx, orgId, payment.id, planned);

    if (amountForInvoice === 0) {
      const st = await calculateInvoicePaymentStatus(
        tx,
        primaryInvoice.invoiceNumber,
        money(primaryInvoice.totalAmount),
        orgId,
        primaryInvoice.id
      );
      await tx.invoice.update({
        where: { id: primaryInvoice.id },
        data: { status: st.status },
      });
    }
  };

  if (typeof prisma.$transaction === "function") {
    return prisma.$transaction(run, { timeout: 30000, maxWait: 10000 });
  }
  return run(prisma);
}
