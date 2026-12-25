import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { createHandler, ok } from "@/lib/api/handler";
import { orgWhere } from "@/lib/core/tenant";

const reactivateSchema = z.object({ customerId: z.coerce.number().int().positive() });

export const POST = createHandler(
  { permission: "manage_customers", errorMessage: "Failed to reactivate customer" },
  async ({ req, session }) => {
    const parsed = reactivateSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return ok({ success: false, message: parsed.error.issues[0]?.message ?? "Invalid input" }, 400);
    }

    const customer = await prisma.customers.findFirst({
      where: orgWhere(session, { id: parsed.data.customerId }),
      select: { id: true, CompanyName: true, ActiveStatus: true },
    });
    if (!customer) return ok({ success: false, message: "Customer not found" }, 404);
    if (customer.ActiveStatus === "Active") return ok({ success: false, message: "Customer is already active" }, 400);

    const updated = await prisma.customers.update({
      where: { id: customer.id },
      data: { ActiveStatus: "Active" },
      select: { id: true, CompanyName: true, PersonName: true, Email: true, ActiveStatus: true },
    });

    return ok({ success: true, message: `Customer ${updated.CompanyName} has been reactivated`, customer: updated });
  }
);

export const GET = createHandler(
  { permission: "view_customers", errorMessage: "Failed to fetch inactive customers" },
  async ({ session }) => {
    const inactive = await prisma.customers.findMany({
      where: orgWhere(session, { ActiveStatus: "Inactive" }),
      select: {
        id: true, CompanyName: true, PersonName: true, Email: true, createdAt: true,
        invoices: {
          select: { shipment: { select: { shipmentDate: true, trackingId: true } } },
          orderBy: { shipment: { shipmentDate: "desc" } },
          take: 1,
        },
      },
      orderBy: { createdAt: "desc" },
    });

    return ok({
      success: true,
      message: `Found ${inactive.length} inactive customers`,
      count: inactive.length,
      customers: inactive.map((c) => {
        const last = c.invoices[0]?.shipment?.shipmentDate;
        return {
          id: c.id,
          companyName: c.CompanyName,
          personName: c.PersonName,
          email: c.Email,
          lastShipmentDate: last ? last.toISOString().split("T")[0] : "No shipments found",
          customerSince: c.createdAt.toISOString().split("T")[0],
        };
      }),
    });
  }
);
