import { prisma } from "@/lib/prisma";
import { createHandler, ok } from "@/lib/api/handler";
import { orgWhere } from "@/lib/core/tenant";
import { validateZoneRenameInput } from "@/lib/rates/zonesAndRatesUtils";

export const PATCH = createHandler(
  { permission: "manage_statuses", errorMessage: "Failed to rename zone" },
  async ({ req, session }) => {
    const body = await req.json().catch(() => ({}));
    const validated = validateZoneRenameInput(body);
    if (!validated.ok) {
      return ok({ success: false, message: validated.error }, 400);
    }

    const { service, fromZone, toZone, syncRates } = validated.data;

    const existingCount = await prisma.zone.count({
      where: orgWhere(session, { service, zone: fromZone }),
    });
    if (existingCount === 0) {
      return ok({ success: false, message: `Zone "${fromZone}" not found for this service.` }, 404);
    }

    const txResult = syncRates
      ? await prisma.$transaction([
          prisma.zone.updateMany({
            where: orgWhere(session, { service, zone: fromZone }),
            data: { zone: toZone },
          }),
          prisma.rate.updateMany({
            where: orgWhere(session, { service: { equals: service }, zone: fromZone }),
            data: { zone: toZone },
          }),
        ])
      : [
          await prisma.zone.updateMany({
            where: orgWhere(session, { service, zone: fromZone }),
            data: { zone: toZone },
          }),
        ];

    const zoneRes = txResult[0];
    const movedRates = txResult[1]?.count ?? 0;
    return ok({
      success: true,
      movedZones: zoneRes.count,
      movedRates,
      fromZone,
      toZone,
      message: syncRates && movedRates > 0
        ? `Renamed "${fromZone}" to "${toZone}" (${zoneRes.count} countries, ${movedRates} rate rows updated).`
        : `Renamed "${fromZone}" to "${toZone}" (${zoneRes.count} countries updated).`,
    });
  }
);
