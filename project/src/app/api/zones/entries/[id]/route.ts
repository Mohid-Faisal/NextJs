import { prisma } from "@/lib/prisma";
import { createHandler, ok, parseIntId } from "@/lib/api/handler";
import { orgWhere } from "@/lib/core/tenant";
import { validateZoneInput } from "@/lib/rates/zonesAndRatesUtils";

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
    });
    if (!validated.ok) {
      return ok({ success: false, message: validated.error }, 400);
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
