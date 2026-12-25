import { prisma } from "@/lib/prisma";
import { createHandler, HttpError, ok } from "@/lib/api/handler";
import { orgWhere } from "@/lib/core/tenant";
import {
  deleteShipmentCascade,
  findPartyByNameCascade,
  isCustomerInvoiceRecord,
  isVendorInvoiceRecord,
  verifyPending2FA,
  verifyUserPassword,
} from "@/lib/shipments/shipmentService";

export const GET = createHandler(
  { permission: "view_shipments", parseIdParam: "id", errorMessage: "Failed to fetch shipment" },
  async ({ session, id }) => {
    const shipment = await prisma.shipment.findFirst({
      where: orgWhere(session, { id }),
      include: {
        invoices: {
          include: { customer: true, vendor: true },
          orderBy: { id: "asc" },
          take: 10,
        },
      },
    });
    if (!shipment) throw new HttpError(404, "Shipment not found");

    const customerInvoice = shipment.invoices?.find(isCustomerInvoiceRecord);
    const vendorInvoice = shipment.invoices?.find(isVendorInvoiceRecord);
    const resolvedVendorCost =
      Number(shipment.cos) > 0
        ? Number(shipment.cos)
        : Number(vendorInvoice?.totalAmount) > 0
          ? Number(vendorInvoice?.totalAmount)
          : 0;

    let customer = customerInvoice?.customer ?? null;
    const [matchedCustomer, recipient] = await Promise.all([
      !customer && shipment.senderName
        ? findPartyByNameCascade(prisma.customers, session, String(shipment.senderName))
        : Promise.resolve(null),
      shipment.recipientName
        ? findPartyByNameCascade(prisma.recipients, session, String(shipment.recipientName))
        : Promise.resolve(null),
    ]);
    if (!customer) customer = matchedCustomer;

    return ok({
      shipment: { ...shipment, cos: resolvedVendorCost },
      vendorInvoice,
      customer,
      recipient,
    });
  }
);

export const DELETE = createHandler(
  { permission: "delete_shipment", parseIdParam: "id", errorMessage: "Failed to delete shipment" },
  async ({ req, session, id }) => {
    const body = (await req.json()) as { password?: string; verificationCode?: string };
    const user = await verifyUserPassword(session.userId, body.password, "Password is required for deletion");
    await verifyPending2FA(user, body.verificationCode);

    const summary = await deleteShipmentCascade(session, id);
    return ok(summary);
  }
);
