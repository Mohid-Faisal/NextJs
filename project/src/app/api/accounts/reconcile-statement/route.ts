import { prisma } from "@/lib/prisma";
import { createHandler, HttpError, ok } from "@/lib/api/handler";
import { orgWhere } from "@/lib/core/tenant";
import { money } from "@/lib/core/format";
import { getExcelField, readExcelUpload } from "@/lib/accounts/paymentsService";
import { reconcileVendorStatement } from "@/lib/accounts/statementReconciler";

export const POST = createHandler(
  { permission: "manage_billing", errorMessage: "Failed to reconcile vendor statement" },
  async ({ req, session }) => {
    const { formData, rows } = await readExcelUpload(req);
    const vendorId = parseInt(String(formData.get("vendorId") ?? ""), 10);
    if (!Number.isFinite(vendorId)) {
      throw new HttpError(400, "Valid vendorId is required");
    }
    const vendor = await prisma.vendors.findFirst({
      where: orgWhere(session, { id: vendorId }),
      select: { id: true, CompanyName: true, currentBalance: true },
    });
    if (!vendor) throw new HttpError(404, "Vendor not found");

    const fromRaw = String(formData.get("fromDate") ?? "").trim();
    const toRaw = String(formData.get("toDate") ?? "").trim();
    const dateFilter =
      fromRaw || toRaw
        ? {
            ...(fromRaw ? { gte: new Date(`${fromRaw}T00:00:00.000Z`) } : {}),
            ...(toRaw ? { lte: new Date(`${toRaw}T23:59:59.999Z`) } : {}),
          }
        : undefined;

    const [dbInvoices, dbPayments] = await Promise.all([
      prisma.invoice.findMany({
        where: orgWhere(session, {
          vendorId,
          profile: "Vendor",
          status: { not: "Cancelled" },
          ...(dateFilter ? { invoiceDate: dateFilter } : {}),
        }),
        select: {
          id: true,
          invoiceNumber: true,
          trackingNumber: true,
          totalAmount: true,
          invoiceDate: true,
          status: true,
          shipment: { select: { cosPending: true } },
        },
        orderBy: { invoiceDate: "asc" },
      }),
      prisma.payment.findMany({
        where: orgWhere(session, {
          toVendorId: vendorId,
          transactionType: "EXPENSE",
          ...(dateFilter ? { date: dateFilter } : {}),
        }),
        select: { id: true, date: true, amount: true, reference: true, invoice: true },
        orderBy: { date: "asc" },
      }),
    ]);

    const mappedRows = rows.map((row) => ({
      date: getExcelField(row, ["date", "voucher date", "booking date", "shipment date", "invoice date"]),
      trackingId: getExcelField(row, ["tracking", "tracking id", "tracking number", "awb", "awb no", "cn", "cn no", "airway bill"]),
      invoiceNumber: getExcelField(row, ["invoice", "invoice #", "invoice no", "invoice number", "bill", "bill no"]),
      reference: getExcelField(row, ["reference", "ref", "ref.", "ref no", "cheque no"]),
      debit: getExcelField(row, ["debit", "bill amount", "charges", "cost", "vendor cost", "dr"]),
      credit: getExcelField(row, ["credit", "payment", "paid", "received", "cr"]),
      amount: getExcelField(row, ["amount", "net amount", "total", "total amount", "value"]),
      description: getExcelField(row, ["description", "desc", "particulars", "details", "narration", "remarks"]),
    }));

    const result = reconcileVendorStatement(
      mappedRows,
      dbInvoices.map((i) => ({
        id: i.id,
        invoiceNumber: i.invoiceNumber,
        trackingNumber: i.trackingNumber,
        totalAmount: money(i.totalAmount),
        invoiceDate: i.invoiceDate.toISOString(),
        status: i.status,
        cosPending: Boolean(i.shipment?.cosPending),
      })),
      dbPayments.map((p) => ({
        id: p.id,
        date: p.date.toISOString(),
        amount: money(p.amount),
        reference: p.reference,
        invoice: p.invoice,
      }))
    );

    return ok({
      vendor: {
        id: vendor.id,
        CompanyName: vendor.CompanyName,
        currentBalance: money(vendor.currentBalance),
      },
      ...result,
    });
  }
);
