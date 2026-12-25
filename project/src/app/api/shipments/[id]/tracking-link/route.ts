import { prisma } from "@/lib/prisma";
import { createHandler, HttpError, ok } from "@/lib/api/handler";
import { orgWhere } from "@/lib/core/tenant";
import { buildTrackingUrl } from "@/lib/trackingToken";

export const GET = createHandler(
  { permission: "view_shipments", parseIdParam: "id" },
  async ({ session, id }) => {
    const shipment = await prisma.shipment.findFirst({
      where: orgWhere(session, { id }),
      select: { trackingId: true, invoiceNumber: true },
    });
    if (!shipment) throw new HttpError(404, "Shipment not found");

    const publicId = shipment.trackingId || shipment.invoiceNumber;
    if (!publicId) {
      throw new HttpError(400, "Shipment has no tracking or booking reference yet");
    }

    return ok({
      success: true,
      trackingId: publicId,
      url: buildTrackingUrl(publicId),
    });
  }
);
