import { prisma } from "@/lib/prisma";
import { createHandler, ok, parseIntId } from "@/lib/api/handler";
import { orgWhere } from "@/lib/core/tenant";
import { validateRateInput } from "@/lib/rates/zonesAndRatesUtils";

export const PATCH = createHandler(
  { permission: "manage_billing", errorMessage: "Failed to update rate entry" },
  async ({ req, session, params }) => {
    const id = parseIntId(params.id, "rate ID");
    const existing = await prisma.rate.findFirst({ where: orgWhere(session, { id }) });
    if (!existing) {
      return ok({ success: false, message: "Rate entry not found." }, 404);
    }

    const body = await req.json().catch(() => ({}));
    const validated = validateRateInput({
      vendor: body.vendor ?? existing.vendor,
      service: body.service ?? existing.service,
      zone: body.zone ?? existing.zone,
      weight: body.weight !== undefined ? body.weight : existing.weight,
      price: body.price !== undefined ? body.price : existing.price,
      docType: body.docType ?? existing.docType,
    });
    if (!validated.ok) {
      return ok({ success: false, message: validated.error }, 400);
    }

    const updated = await prisma.rate.update({
      where: { id: existing.id },
      data: validated.data,
    });

    return ok({ success: true, data: updated, message: "Rate entry updated successfully." });
  }
);

export const DELETE = createHandler(
  { permission: "manage_billing", errorMessage: "Failed to delete rate entry" },
  async ({ session, params }) => {
    const id = parseIntId(params.id, "rate ID");
    const existing = await prisma.rate.findFirst({ where: orgWhere(session, { id }) });
    if (!existing) {
      return ok({ success: false, message: "Rate entry not found." }, 404);
    }

    await prisma.rate.delete({ where: { id: existing.id } });
    return ok({ success: true, message: "Rate entry deleted successfully." });
  }
);
