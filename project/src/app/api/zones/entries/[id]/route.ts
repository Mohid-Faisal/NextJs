import { prisma } from "@/lib/prisma";
import { createHandler, ok, parseIntId } from "@/lib/api/handler";
import { orgWhere } from "@/lib/core/tenant";
import {
  findDuplicateZoneEntry,
  formatDuplicateZoneMessage,
  validateZoneInput,
} from "@/lib/rates/zonesAndRatesUtils";

export const PATCH = createHandler(
  { permission: "manage_statuses", errorMessage: "Failed to update zone mapping" },
  async ({ req, session, params }) => {
    const id = parseIntId(params.id, "zone ID");
    const existing = await prisma.zone.findFirst({ where: orgWhere(session, { id }) });
    if (!existing) {
      return ok({ success: false, message: "Zone mapping not found." }, 404);
    }

    const body = await req.json().catch(() => ({}));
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

    const existingForService = await prisma.zone.findMany({
      where: orgWhere(session, { service: validated.data.service }),
      select: { id: true, code: true, country: true, zone: true, service: true, isActive: true },
    });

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

    const updated = await prisma.zone.update({
      where: { id: existing.id },
      data: validated.data,
    });

    return ok({ success: true, data: updated, message: "Zone mapping updated successfully." });
  }
);

export const DELETE = createHandler(
  { permission: "manage_statuses", errorMessage: "Failed to delete zone mapping" },
  async ({ session, params }) => {
    const id = parseIntId(params.id, "zone ID");
    const existing = await prisma.zone.findFirst({ where: orgWhere(session, { id }) });
    if (!existing) {
      return ok({ success: false, message: "Zone mapping not found." }, 404);
    }

    await prisma.zone.delete({ where: { id: existing.id } });
    return ok({ success: true, message: "Zone mapping deleted successfully." });
  }
);
