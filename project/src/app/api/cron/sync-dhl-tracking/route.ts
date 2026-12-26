import { prisma } from "@/lib/prisma";
import { createHandler, ok } from "@/lib/api/handler";
import { syncActiveShipmentsAllCarriers } from "@/lib/carriers/carrierRegistry";

export const dynamic = "force-dynamic";

export const GET = createHandler(
  { auth: "cron", errorMessage: "Failed to run carrier tracking sync cron" },
  async () => {
    const result = await syncActiveShipmentsAllCarriers(prisma, { limitPerCarrier: 25 });
    return ok({ success: true, ...result });
  }
);
