import { prisma } from "@/lib/prisma";
import { createHandler, HttpError, ok } from "@/lib/api/handler";
import { findOrgInvoiceByNumber, orgWhere } from "@/lib/core/tenant";
import { money } from "@/lib/core/format";
import { parseDateInputAsLocalDate } from "@/lib/noteFormats";
import { allocateExcessPayment, calculateInvoicesPaymentStatuses } from "@/lib/accounts/invoicePayments";
import { OUTSTANDING_INVOICE_STATUSES } from "@/lib/stateMachines";

const OUTSTANDING = [...OUTSTANDING_INVOICE_STATUSES];

export const POST = createHandler(
  { permission: "manage_billing", errorMessage: "Failed to allocate payment" },
  async ({ req, session }) => {
    const { customerId, vendorId, excessAmount, originalInvoiceNumber, paymentReference, paymentType, paymentDate } =
      await req.json();

    if (!excessAmount || !originalInvoiceNumber || !paymentReference || !paymentType) {
      throw new HttpError(400, "Excess amount, original invoice number, payment reference, and payment type are required");
    }
    const isCustomer = paymentType === "CUSTOMER_PAYMENT";
    if (isCustomer && !customerId) throw new HttpError(400, "Customer ID is required for customer payment allocation");
    if (!isCustomer && !vendorId) throw new HttpError(400, "Vendor ID is required for vendor payment allocation");

    const parsedCustId = customerId ? parseInt(String(customerId), 10) : null;
    const parsedVenId = vendorId ? parseInt(String(vendorId), 10) : null;

    const [originalInvoice, party] = await Promise.all([
      findOrgInvoiceByNumber(session, originalInvoiceNumber),
      isCustomer
        ? prisma.customers.findFirst({ where: orgWhere(session, { id: parsedCustId! }), select: { id: true } })
        : prisma.vendors.findFirst({ where: orgWhere(session, { id: parsedVenId! }), select: { id: true } }),
    ]);
    if (!originalInvoice) throw new HttpError(404, "Invoice not found");
    if (!party) throw new HttpError(404, isCustomer ? "Customer not found" : "Vendor not found");

    const excessAmountNum = parseFloat(excessAmount.toString());
    if (!Number.isFinite(excessAmountNum) || excessAmountNum <= 0) {
      throw new HttpError(400, "Excess amount must be greater than 0");
    }

    const allocation = await prisma.$transaction(
      (tx) =>
        allocateExcessPayment(
          tx,
          parsedCustId,
          parsedVenId,
          excessAmountNum,
          originalInvoiceNumber,
          paymentReference,
          paymentType,
          paymentDate ? parseDateInputAsLocalDate(paymentDate).toISOString() : undefined,
          session.organizationId
        ),
      { timeout: 30000 }
    );

    return ok({ success: true, message: "Payment allocation completed successfully", allocation });
  }
);

export const GET = createHandler(
  { permission: "view_revenue", errorMessage: "Failed to fetch outstanding invoices" },
  async ({ session, searchParams }) => {
    const customerId = searchParams.get("customerId");
    const vendorId = searchParams.get("vendorId");
    const paymentType = searchParams.get("paymentType");
    if (!customerId && !vendorId) throw new HttpError(400, "Either customerId or vendorId is required");

    const isCustomer = paymentType === "CUSTOMER_PAYMENT" && Boolean(customerId);
    const isVendor = paymentType === "VENDOR_PAYMENT" && Boolean(vendorId);
    if (!isCustomer && !isVendor) return ok({ success: true, outstandingInvoices: [] });

    const partyId = parseInt((isCustomer ? customerId : vendorId)!, 10);
    const party = isCustomer
      ? await prisma.customers.findFirst({ where: orgWhere(session, { id: partyId }), select: { id: true } })
      : await prisma.vendors.findFirst({ where: orgWhere(session, { id: partyId }), select: { id: true } });
    if (!party) throw new HttpError(404, isCustomer ? "Customer not found" : "Vendor not found");

    const invoices = await prisma.invoice.findMany({
      where: orgWhere(session, {
        ...(isCustomer ? { customerId: partyId, profile: "Customer" } : { vendorId: partyId, profile: "Vendor" }),
        status: { in: OUTSTANDING },
      }),
      orderBy: { invoiceDate: "asc" },
      include: isCustomer ? { customer: true } : { vendor: true },
    });

    const statusMap = await calculateInvoicesPaymentStatuses(prisma, invoices, session.organizationId);
    const enriched = invoices.map((inv) => {
      const totalAmount = money(inv.totalAmount);
      const remainingAmount = statusMap.get(inv.id)?.remainingAmount ?? totalAmount;
      return { ...inv, totalAmount, remainingAmount };
    });

    return ok({ success: true, outstandingInvoices: enriched.filter((i) => i.remainingAmount > 0) });
  }
);
