import { prisma } from "@/lib/prisma";
import { createHandler, ok } from "@/lib/api/handler";
import { syncActiveShipmentsAllCarriers } from "@/lib/carriers/carrierRegistry";

export const POST = createHandler(
  { auth: "superAdmin", errorMessage: "Failed to sync active shipments" },
  async ({ req }) => {
    const body = await req.json().catch(() => ({}));
    const limitPerCarrier = body?.limitPerCarrier != null ? Number(body.limitPerCarrier) : 25;
    const result = await syncActiveShipmentsAllCarriers(prisma, {
      limitPerCarrier: Number.isFinite(limitPerCarrier) ? limitPerCarrier : 25,
    });
    return ok({ success: true, ...result });
  }
);
