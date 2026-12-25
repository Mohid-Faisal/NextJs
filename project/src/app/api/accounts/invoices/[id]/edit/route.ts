import { prisma } from "@/lib/prisma";
import { createHandler, HttpError, ok } from "@/lib/api/handler";
import { findOrgInvoice } from "@/lib/core/tenant";
import { money } from "@/lib/core/format";
import { parseDateInputAsLocalDate } from "@/lib/noteFormats";
import { updateInvoiceBalance, updateJournalEntriesForInvoice } from "@/lib/server/ledger";

export const GET = createHandler(
  { permission: "view_revenue", parseIdParam: "id", errorMessage: "Failed to fetch invoice" },
  async ({ session, id: shipmentId, searchParams }) => {
    const invID = searchParams.get("invID");
    if (!invID) throw new HttpError(400, "Invoice ID is required");

    const invoice: any = await findOrgInvoice(
      session,
      parseInt(invID, 10),
      { shipmentId },
      { shipment: true, customer: true, vendor: true }
    );
    if (!invoice) {
      throw new HttpError(404, "Invoice not found", { details: { shipmentId: String(shipmentId), invID } });
    }

    return ok({
      ...invoice,
      discount: invoice.discount !== undefined ? invoice.discount : invoice.shipment?.discount || 0,
    });
  }
);

export const PUT = createHandler(
  { permission: "manage_billing", parseIdParam: "id", errorMessage: "Failed to update invoice" },
  async ({ req, session, id: shipmentId, searchParams }) => {
    const invID = searchParams.get("invID");
    if (!invID) throw new HttpError(400, "Invoice ID is required");

    const invoiceId = parseInt(invID, 10);
    const body = await req.json();

    const current: any = await findOrgInvoice(session, invoiceId, {}, { customer: true, vendor: true, shipment: true });
    if (!current) throw new HttpError(404, "Invoice not found");

    const oldAmount = money(current.totalAmount);
    const newAmount = parseFloat(body.totalAmount) || 0;
    const amountChanged = Math.abs(oldAmount - newAmount) > 0.0001;
    const newInvoiceDate = body.invoiceDate ? parseDateInputAsLocalDate(body.invoiceDate) : current.invoiceDate;
    const dateChanged = Boolean(
      body.invoiceDate && current.invoiceDate && newInvoiceDate.getTime() !== new Date(current.invoiceDate).getTime()
    );
    const numberChanged = Boolean(body.invoiceNumber && body.invoiceNumber !== current.invoiceNumber);

    const updatedInvoice = await prisma.$transaction(
      async (tx) => {
        const invoice = await tx.invoice.update({
          where: { id: invoiceId },
          data: {
            invoiceNumber: body.invoiceNumber || current.invoiceNumber,
            invoiceDate: newInvoiceDate,
            totalAmount: newAmount,
            fscCharges: parseFloat(body.fscCharges) || 0,
            discount: parseFloat(body.discount) || 0,
            dayWeek:
              body.shipment?.dayWeek !== undefined
                ? body.shipment.dayWeek === true || body.shipment.dayWeek === "D"
                  ? "D"
                  : "W"
                : current.dayWeek,
            lineItems: body.lineItems || current.lineItems,
            disclaimer: body.disclaimer || current.disclaimer,
          },
        });

        const targetShipmentId = (shipmentId > 0 ? shipmentId : null) || current.shipmentId || current.shipment?.id || null;
        if (targetShipmentId) {
          const isVendor = Boolean(current.vendorId || current.vendor || current.profile?.toLowerCase() === "vendor");
          const shipUpdate: any = {};
          const fscVal = body.fscCharges ?? body.shipment?.fuelSurcharge;
          const discVal = body.discount ?? body.shipment?.discount;

          if (body.shipment?.trackingId) shipUpdate.trackingId = body.shipment.trackingId;
          if (body.shipment?.destination) shipUpdate.destination = body.shipment.destination;
          if (body.shipment && body.referenceNumber !== undefined) shipUpdate.referenceNumber = body.referenceNumber;
          if (discVal !== undefined) shipUpdate.discount = parseFloat(discVal) || 0;
          if (fscVal !== undefined) shipUpdate.fuelSurcharge = parseFloat(fscVal) || 0;
          if (body.shipment?.packages !== undefined) shipUpdate.packages = body.shipment.packages;
          if (body.shipment?.calculatedValues !== undefined) shipUpdate.calculatedValues = body.shipment.calculatedValues;

          const existingCalc = shipUpdate.calculatedValues || current.shipment?.calculatedValues;
          if (existingCalc) {
            try {
              const calc = typeof existingCalc === "string" ? JSON.parse(existingCalc) : { ...existingCalc };
              if (fscVal !== undefined) calc.fuelSurcharge = parseFloat(fscVal) || 0;
              if (discVal !== undefined) calc.discount = parseFloat(discVal) || 0;
              if (amountChanged) {
                if (isVendor) {
                  calc.cos = newAmount;
                  calc.vendorPrice = newAmount;
                } else {
                  calc.total = newAmount;
                }
              }
              shipUpdate.calculatedValues = calc;
            } catch {
              // ignore malformed JSON
            }
          }

          if (amountChanged) {
            if (isVendor) shipUpdate.cos = newAmount;
            else {
              shipUpdate.totalCost = newAmount;
              shipUpdate.price = newAmount;
            }
          }

          if (Object.keys(shipUpdate).length > 0) {
            await tx.shipment.update({ where: { id: targetShipmentId }, data: shipUpdate });
          }
        }

        if (amountChanged) {
          await updateInvoiceBalance(
            tx,
            invoiceId,
            oldAmount,
            newAmount,
            current.customerId,
            current.customerId,
            current.vendorId,
            current.vendorId
          );
        }

        if (amountChanged || dateChanged || numberChanged) {
          await updateJournalEntriesForInvoice(
            tx,
            invoiceId,
            oldAmount,
            newAmount,
            current.customerId,
            current.customerId,
            current.vendorId,
            current.vendorId,
            invoice.invoiceNumber,
            `Updated invoice: ${invoice.invoiceNumber} - ${body.shipment?.destination || current.destination || "N/A"}`,
            session.organizationId,
            newInvoiceDate ? new Date(newInvoiceDate) : undefined
          );
        }

        return invoice;
      },
      { timeout: 60000, maxWait: 15000 }
    );

    return ok({ success: true, message: "Invoice updated successfully", invoice: updatedInvoice });
  }
);
