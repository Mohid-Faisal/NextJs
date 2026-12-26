import { prisma } from "@/lib/prisma";
import { createHandler, ok } from "@/lib/api/handler";
import { validateRateInput } from "@/lib/rates/zonesAndRatesUtils";

export const POST = createHandler(
  { permission: "manage_billing", errorMessage: "Failed to create rate entry" },
  async ({ req, session }) => {
    const body = await req.json().catch(() => ({}));
    const validated = validateRateInput(body);
    if (!validated.ok) {
      return ok({ success: false, message: validated.error }, 400);
    }

    const created = await prisma.rate.create({
      data: { ...validated.data, organizationId: session.organizationId },
    });

    return ok({ success: true, data: created, message: "Rate entry added successfully." }, 201);
  }
);
