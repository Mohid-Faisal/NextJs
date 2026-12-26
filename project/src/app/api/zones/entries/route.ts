import { prisma } from "@/lib/prisma";
import { createHandler, ok } from "@/lib/api/handler";
import { orgData } from "@/lib/core/tenant";
import { validateZoneInput } from "@/lib/rates/zonesAndRatesUtils";

export const POST = createHandler(
  { permission: "manage_statuses", errorMessage: "Failed to create zone mapping" },
  async ({ req, session }) => {
    const body = await req.json().catch(() => ({}));
    const validated = validateZoneInput(body);
    if (!validated.ok) {
      return ok({ success: false, message: validated.error }, 400);
    }

    const created = await prisma.zone.create({
      data: orgData(session, validated.data),
    });

    return ok({ success: true, data: created, message: "Zone mapping added successfully." }, 201);
  }
);
