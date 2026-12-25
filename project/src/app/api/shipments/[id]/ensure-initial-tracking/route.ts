import { prisma } from "@/lib/prisma";
import { createHandler, HttpError, ok } from "@/lib/api/handler";
import { orgWhere } from "@/lib/core/tenant";
import {
  buildInitialTrackingHistory,
  parseTrackingHistory,
} from "@/lib/shipments/shipmentService";

const CUSTOMER_INVOICE_INCLUDE = {
  invoices: {
    where: { profile: "Customer" },
    select: { id: true, status: true },
  },
} as const;

export const POST = createHandler(
  { parseIdParam: "id", errorMessage: "Failed to ensure initial tracking" },
  async ({ session, id }) => {
    const shipment = await prisma.shipment.findFirst({
      where: orgWhere(session, { id }),
      include: CUSTOMER_INVOICE_INCLUDE,
    });
    if (!shipment) throw new HttpError(404, "Shipment not found");

    const existing = parseTrackingHistory(
      (shipment as { trackingStatusHistory?: unknown }).trackingStatusHistory
    );
    if (existing.length > 0) {
      return ok({ success: true, shipment });
    }

    const shipmentDateTime = shipment.shipmentDate
      ? new Date(shipment.shipmentDate)
      : new Date(shipment.createdAt);

    const updated = await prisma.shipment.update({
      where: { id },
      data: {
        trackingStatusHistory: buildInitialTrackingHistory(shipmentDateTime) as unknown as object,
        trackingStatus: "Picked Up",
      } as Record<string, unknown>,
      include: CUSTOMER_INVOICE_INCLUDE,
    });

    return ok({ success: true, shipment: updated });
  }
);
