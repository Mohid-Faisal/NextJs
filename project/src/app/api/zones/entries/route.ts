import { prisma } from "@/lib/prisma";
import { createHandler, ok } from "@/lib/api/handler";
import { orgWhere } from "@/lib/core/tenant";
import {
  findDuplicateZoneEntry,
  formatDuplicateZoneMessage,
  validateZoneInput,
} from "@/lib/rates/zonesAndRatesUtils";

export const POST = createHandler(
  { permission: "manage_statuses", errorMessage: "Failed to create zone mapping" },
  async ({ req, session }) => {
    const body = await req.json().catch(() => ({}));
    const validated = validateZoneInput(body);
    if (!validated.ok) {
      return ok({ success: false, message: validated.error }, 400);
    }

    const existingForService = await prisma.zone.findMany({
      where: orgWhere(session, { service: validated.data.service }),
      select: { id: true, code: true, country: true, zone: true, service: true, isActive: true },
    });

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

    const created = await prisma.zone.create({
      data: { ...validated.data, organizationId: session.organizationId },
    });

    return ok({ success: true, data: created, message: "Zone mapping added successfully." }, 201);
  }
);
