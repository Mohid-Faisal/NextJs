import { prisma } from "@/lib/prisma";
import { createHandler, ok } from "@/lib/api/handler";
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

export const POST = createHandler(
  { permission: "manage_statuses", errorMessage: "Failed to create zone mapping" },
  async ({ req, session }) => {
    const hasIsActive = await ensureZoneIsActiveColumn();
    const body = await req.json().catch(() => ({}));
    const validated = validateZoneInput(body);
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

    const duplicate = findDuplicateZoneEntry(existingForService, validated.data);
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
    const created = hasIsActive
      ? await prisma.zone.create({
          data: {
            ...baseData,
            organizationId: session.organizationId,
            isActive,
          },
          select: ZONE_SELECT_WITH_ACTIVE,
        })
      : await prisma.zone.create({
          data: {
            ...baseData,
            organizationId: session.organizationId,
          },
          select: ZONE_SELECT_BASE,
        });

    return ok(
      {
        success: true,
        data: normalizeZoneActive(created),
        message: "Zone mapping added successfully.",
      },
      201
    );
  }
);
