import { prisma } from "@/lib/prisma";
import { createHandler, ok, parseIntId } from "@/lib/api/handler";
import { orgWhere } from "@/lib/core/tenant";
import {
  findDuplicateZoneEntry,
  formatDuplicateZoneMessage,
  validateZoneInput,
} from "@/lib/rates/zonesAndRatesUtils";
import {
  ensureZoneIsActiveColumn,
  normalizeZoneActive,
  ZONE_CHECK_SELECT_BASE,
  ZONE_CHECK_SELECT_WITH_ACTIVE,
  ZONE_SELECT_BASE,
  ZONE_SELECT_WITH_ACTIVE,
} from "@/lib/rates/zoneSchemaGuard";

export const PATCH = createHandler(
  { permission: "manage_statuses", errorMessage: "Failed to update zone mapping" },
  async ({ req, session, params }) => {
    const hasIsActive = await ensureZoneIsActiveColumn();
    const id = parseIntId(params.id, "zone ID");
    const existingRaw = hasIsActive
      ? await prisma.zone.findFirst({ where: orgWhere(session, { id }), select: ZONE_SELECT_WITH_ACTIVE })
      : await prisma.zone.findFirst({ where: orgWhere(session, { id }), select: ZONE_SELECT_BASE });
    if (!existingRaw) {
      return ok({ success: false, message: "Zone mapping not found." }, 404);
    }
    const existing = normalizeZoneActive(existingRaw);

    const body = await req.json().catch(() => ({}));
    if (body.isActive !== undefined && !hasIsActive) {
      return ok(
        {
          success: false,
          message:
            "Zone status column is not available yet. Run npm run db:migrate to enable Active/Inactive toggling.",
        },
        503
      );
    }

    const validated = validateZoneInput({
      code: body.code ?? existing.code,
      country: body.country ?? existing.country,
      zone: body.zone ?? existing.zone,
      service: body.service ?? existing.service,
      phoneCode: body.phoneCode !== undefined ? body.phoneCode : existing.phoneCode,
      isActive: body.isActive !== undefined ? body.isActive : existing.isActive,
    });
    if (!validated.ok) {
      return ok({ success: false, message: validated.error }, 400);
    }

    const existingForService = hasIsActive
      ? (
          await prisma.zone.findMany({
            where: orgWhere(session, { service: validated.data.service }),
            select: ZONE_CHECK_SELECT_WITH_ACTIVE,
          })
        ).map(normalizeZoneActive)
      : (
          await prisma.zone.findMany({
            where: orgWhere(session, { service: validated.data.service }),
            select: ZONE_CHECK_SELECT_BASE,
          })
        ).map(normalizeZoneActive);

    const duplicate = findDuplicateZoneEntry(existingForService, validated.data, existing.id);
    if (duplicate) {
      return ok(
        {
          success: false,
          message: formatDuplicateZoneMessage(duplicate, String(body.service ?? validated.data.service)),
          duplicate,
        },
        409
      );
    }

    const { isActive, ...baseData } = validated.data;
    const updated = hasIsActive
      ? await prisma.zone.update({
          where: { id: existing.id },
          data: { ...baseData, isActive },
          select: ZONE_SELECT_WITH_ACTIVE,
        })
      : await prisma.zone.update({
          where: { id: existing.id },
          data: baseData,
          select: ZONE_SELECT_BASE,
        });

    return ok({
      success: true,
      data: normalizeZoneActive(updated),
      message: "Zone mapping updated successfully.",
    });
  }
);

export const DELETE = createHandler(
  { permission: "manage_statuses", errorMessage: "Failed to delete zone mapping" },
  async ({ session, params }) => {
    const id = parseIntId(params.id, "zone ID");
    const existing = await prisma.zone.findFirst({
      where: orgWhere(session, { id }),
      select: { id: true },
    });
    if (!existing) {
      return ok({ success: false, message: "Zone mapping not found." }, 404);
    }

    await prisma.zone.delete({ where: { id: existing.id } });
    return ok({ success: true, message: "Zone mapping deleted successfully." });
  }
);
