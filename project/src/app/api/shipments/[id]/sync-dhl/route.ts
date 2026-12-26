import { prisma } from "@/lib/prisma";
import { createHandler, HttpError, ok } from "@/lib/api/handler";
import { syncShipmentWithPlatformCarrier } from "@/lib/carriers/carrierRegistry";

export const POST = createHandler(
  { permission: "update_status", parseIdParam: "id", errorMessage: "Failed to sync shipment from carrier" },
  async ({ session, id }) => {
    const res = await syncShipmentWithPlatformCarrier(prisma, session.organizationId, id);
    if (!res.ok) {
      throw new HttpError(res.status || 400, res.error, { code: res.code });
    }
    return ok({ success: true, ...res });
  }
);
