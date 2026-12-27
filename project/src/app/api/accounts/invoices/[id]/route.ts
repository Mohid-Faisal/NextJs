import { prisma } from "@/lib/prisma";
import { createHandler, HttpError, ok } from "@/lib/api/handler";
import { findOrgInvoice, orgWhere } from "@/lib/core/tenant";
import { money } from "@/lib/core/format";
import { parseDateInputAsLocalDate } from "@/lib/noteFormats";
import { updateInvoiceBalance, updateJournalEntriesForInvoice } from "@/lib/server/ledger";
import { assertTransition, INVOICE_STATUS_MACHINE, isValidState } from "@/lib/stateMachines";

const notFoundErr = () => new HttpError(404, "Invoice not found", { message: "Invoice not found" });

export const GET = createHandler(
  { permission: "view_revenue", parseIdParam: "id", errorMessage: "Failed to fetch invoice" },
  async ({ session, id }) => {
    const invoice: any = await findOrgInvoice(session, id, {}, { customer: true, vendor: true, shipment: true });
    if (!invoice) throw notFoundErr();

    let recipient = null;
    const name = String(invoice.shipment?.recipientName || "").trim();
    if (name) {
      recipient =
        (await prisma.recipients.findFirst({ where: orgWhere(session, { CompanyName: { equals: name } }) })) ||
        (await prisma.recipients.findFirst({ where: orgWhere(session, { PersonName: { equals: name } }) })) ||
        (await prisma.recipients.findFirst({
          where: orgWhere(session, { OR: [{ CompanyName: { contains: name } }, { PersonName: { contains: name } }] }),
        }));
    }

    return ok({ invoice: { ...invoice, recipient } });
  }
);

export const PUT = createHandler(
  { permission: "manage_billing", parseIdParam: "id", errorMessage: "Failed to update invoice" },
  async ({ req, session, id }) => {
    const body = await req.json();
    const current = await prisma.invoice.findFirst({
      where: orgWhere(session, { id }),
      select: {
        totalAmount: true,
        customerId: true,
        vendorId: true,
        shipmentId: true,
        profile: true,
        invoiceDate: true,
        invoiceNumber: true,
        destination: true,
        status: true,
      },
    });
    if (!current) throw notFoundErr();

    if (
      body.status !== undefined &&
      body.status !== null &&
      String(body.status).trim() !== "" &&
      isValidState(INVOICE_STATUS_MACHINE, current.status)
    ) {
      assertTransition(INVOICE_STATUS_MACHINE, current.status, String(body.status), { allowSelf: true });
    }

    const checkOwned = async (raw: unknown, delegate: any, label: string) => {
      if (raw === undefined || raw === null || raw === "") return;
      const owned = await delegate.findFirst({ where: orgWhere(session, { id: parseInt(String(raw), 10) }), select: { id: true } });
      if (!owned) throw new HttpError(400, `${label} not found in your organization`, { message: `${label} not found in your organization` });
    };
    await Promise.all([
      checkOwned(body.customerId, prisma.customers, "Customer"),
      checkOwned(body.vendorId, prisma.vendors, "Vendor"),
      checkOwned(body.shipmentId, prisma.shipment, "Shipment"),
    ]);

    const oldAmount = money(current.totalAmount);
    const newAmount = body.totalAmount !== undefined ? parseFloat(body.totalAmount) || 0 : oldAmount;
    const oldCustomerId = current.customerId;
    const newCustomerId = body.customerId !== undefined ? (body.customerId ? parseInt(body.customerId, 10) : null) : oldCustomerId;
    const oldVendorId = current.vendorId;
    const newVendorId = body.vendorId !== undefined ? (body.vendorId ? parseInt(body.vendorId, 10) : null) : oldVendorId;

    const updateData: any = {};
    for (const k of ["invoiceNumber", "receiptNumber", "trackingNumber", "destination", "dayWeek", "profile", "lineItems", "disclaimer", "currency", "status"]) {
      if (body[k] !== undefined) updateData[k] = body[k];
    }
    if (body.invoiceDate !== undefined) updateData.invoiceDate = parseDateInputAsLocalDate(body.invoiceDate);
    if (body.weight !== undefined) updateData.weight = parseFloat(body.weight);
    if (body.fscCharges !== undefined) updateData.fscCharges = parseFloat(body.fscCharges || 0);
    if (body.customerId !== undefined) updateData.customerId = newCustomerId;
    if (body.vendorId !== undefined) updateData.vendorId = newVendorId;
    if (body.shipmentId !== undefined) updateData.shipmentId = body.shipmentId ? parseInt(body.shipmentId, 10) : null;
    if (body.totalAmount !== undefined) updateData.totalAmount = newAmount;

    const result = await prisma.$transaction(
      async (tx) => {
        const invoice = await tx.invoice.update({
          where: { id },
          data: updateData,
          include: { customer: true, vendor: true, shipment: true },
        });

        const amountChanged = oldAmount !== newAmount;
        const balanceChanged = amountChanged || oldCustomerId !== newCustomerId || oldVendorId !== newVendorId;
        const balanceUpdateResult = balanceChanged
          ? await updateInvoiceBalance(tx, id, oldAmount, newAmount, oldCustomerId, newCustomerId, oldVendorId, newVendorId)
          : { customerUpdated: false, vendorUpdated: false };

        const dateChanged = Boolean(
          updateData.invoiceDate && current.invoiceDate && updateData.invoiceDate.getTime() !== new Date(current.invoiceDate).getTime()
        );
        const numberChanged = Boolean(updateData.invoiceNumber && updateData.invoiceNumber !== current.invoiceNumber);
        const journalNeedsUpdate = balanceChanged || dateChanged || numberChanged;

        const journalUpdateResult = journalNeedsUpdate
          ? await updateJournalEntriesForInvoice(
              tx,
              id,
              oldAmount,
              newAmount,
              oldCustomerId,
              newCustomerId,
              oldVendorId,
              newVendorId,
              body.invoiceNumber || invoice.invoiceNumber,
              `Updated invoice: ${body.invoiceNumber || invoice.invoiceNumber} - ${body.destination || invoice.destination || "N/A"}`,
              session.organizationId,
              updateData.invoiceDate
            )
          : { customerUpdated: false, vendorUpdated: false };

        const shipmentUpdateResult: { updated: boolean; error: string | null } = { updated: false, error: null };
        const targetShipmentId = invoice.shipmentId || current.shipmentId;
        if (amountChanged && targetShipmentId) {
          const ownedShip = await tx.shipment.findFirst({
            where: orgWhere(session, { id: targetShipmentId }),
            select: { id: true, calculatedValues: true },
          });
          if (!ownedShip) {
            shipmentUpdateResult.error = "Linked shipment does not belong to your organization";
          } else {
            const isVendor = invoice.profile === "Vendor" || Boolean(invoice.vendorId || current.vendorId);
            if (isVendor) {
              let updatedCalc: any;
              if (ownedShip.calculatedValues) {
                try {
                  const calc =
                    typeof ownedShip.calculatedValues === "string"
                      ? JSON.parse(ownedShip.calculatedValues)
                      : { ...(ownedShip.calculatedValues as Record<string, unknown>) };
                  calc.cos = newAmount;
                  calc.vendorPrice = newAmount;
                  updatedCalc = calc;
                } catch {
                  // ignore malformed JSON
                }
              }
              await tx.shipment.update({
                where: { id: targetShipmentId },
                data: { cos: newAmount, ...(updatedCalc ? { calculatedValues: updatedCalc } : {}) },
              });
            } else {
              await tx.shipment.update({ where: { id: targetShipmentId }, data: { totalCost: newAmount } });
            }
            shipmentUpdateResult.updated = true;
          }
        }

        return {
          invoice,
          balanceUpdated: balanceChanged,
          balanceUpdateResult,
          journalUpdated: journalNeedsUpdate,
          journalUpdateResult,
          shipmentUpdated: amountChanged && Boolean(targetShipmentId),
          shipmentUpdateResult,
        };
      },
      { timeout: 30000 }
    );

    return ok({ success: true, message: "Invoice updated successfully", ...result });
  }
);

export const DELETE = createHandler(
  { permission: "manage_billing", parseIdParam: "id", errorMessage: "Failed to delete invoice" },
  async ({ session, id }) => {
    const existing = await findOrgInvoice(session, id);
    if (!existing) throw new HttpError(404, "Invoice not found");

    const invNum = existing.invoiceNumber;
    const invAmount = money(existing.totalAmount);

    await prisma.$transaction(async (tx) => {
      if (invNum) {
        const jes = await tx.journalEntry.findMany({ where: orgWhere(session, { reference: invNum }), select: { id: true } });
        if (jes.length > 0) {
          const jeIds = jes.map((j) => j.id);
          await tx.journalEntryLine.deleteMany({ where: { journalEntryId: { in: jeIds } } });
          await tx.journalEntry.deleteMany({ where: { id: { in: jeIds } } });
        }

        const reverseSide = async (partyId: number | null, isCustomer: boolean) => {
          if (!partyId) return;
          const txModel: any = isCustomer ? tx.customerTransaction : tx.vendorTransaction;
          const partyModel: any = isCustomer ? tx.customers : tx.vendors;
          const fk = isCustomer ? "customerId" : "vendorId";
          const rows = await txModel.findMany({
            where: orgWhere(session, { [fk]: partyId, type: "DEBIT", OR: [{ reference: invNum }, { invoice: invNum }] }),
          });
          if (rows.length === 0) return;
          const sum = rows.reduce((s: number, t: any) => s + money(t.amount), 0) || invAmount;
          await txModel.deleteMany({ where: { id: { in: rows.map((t: any) => t.id) } } });
          const party = await partyModel.findFirst({ where: orgWhere(session, { id: partyId }) });
          if (party) {
            await partyModel.update({
              where: { id: party.id },
              data: { currentBalance: money(party.currentBalance) + (isCustomer ? sum : -sum) },
            });
          }
        };

        await reverseSide(existing.customerId, true);
        await reverseSide(existing.vendorId, false);
      }

      await tx.paymentAllocation.deleteMany({ where: { invoiceId: id } });
      await tx.invoice.delete({ where: { id } });
    });

    return ok({ message: "Invoice deleted successfully" });
  }
);
