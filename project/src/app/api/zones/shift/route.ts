import { prisma } from "@/lib/prisma";
import { createHandler, ok } from "@/lib/api/handler";
import { orgWhere } from "@/lib/core/tenant";
import { validateZoneShiftInput } from "@/lib/rates/zonesAndRatesUtils";

export const POST = createHandler(
  { permission: "manage_statuses", errorMessage: "Failed to shift countries" },
  async ({ req, session }) => {
    const body = await req.json().catch(() => ({}));
    const validated = validateZoneShiftInput(body);
    if (!validated.ok) {
      return ok({ success: false, message: validated.error }, 400);
    }

    const { service, entryIds, targetZone } = validated.data;

    const result = await prisma.zone.updateMany({
      where: orgWhere(session, {
        service,
        id: { in: entryIds },
      }),
      data: { zone: targetZone },
    });

    if (result.count === 0) {
      return ok({ success: false, message: "No matching country mappings found for this service." }, 404);
    }

    return ok({
      success: true,
      movedCount: result.count,
      targetZone,
      message: `Shifted ${result.count} ${result.count === 1 ? "country" : "countries"} to ${targetZone}.`,
    });
  }
);
