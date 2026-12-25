import { prisma } from "@/lib/prisma";
import { createHandler, ok } from "@/lib/api/handler";
import { orgWhere } from "@/lib/core/tenant";
import { findInactiveCustomers } from "@/lib/customers/inactiveDetection";

const toSummary = (c: Awaited<ReturnType<typeof findInactiveCustomers>>["inactiveCustomers"][number]) => ({
  companyName: c.CompanyName,
  personName: c.PersonName,
  email: c.Email,
  lastShipmentDate: c.lastShipmentDate ? c.lastShipmentDate.toISOString().split("T")[0] : "No shipments found",
  customerSince: c.createdAt.toISOString().split("T")[0],
});

export const POST = createHandler(
  { permission: "manage_customers", errorMessage: "Failed to check inactive customers" },
  async ({ session }) => {
    const { inactiveCustomers } = await findInactiveCustomers({ organizationId: session.organizationId });
    if (inactiveCustomers.length === 0) {
      return ok({ success: true, message: "No inactive customers found", customersMarkedInactive: 0 });
    }

    const updateResult = await prisma.customers.updateMany({
      where: orgWhere(session, { id: { in: inactiveCustomers.map((c) => c.id) } }),
      data: { ActiveStatus: "Inactive" },
    });

    return ok({
      success: true,
      message: `${updateResult.count} customers have been marked as inactive`,
      customersMarkedInactive: updateResult.count,
      customers: inactiveCustomers.map(toSummary),
    });
  }
);

export const GET = createHandler(
  { permission: "view_customers", errorMessage: "Failed to check potentially inactive customers" },
  async ({ session }) => {
    const { inactiveCustomers } = await findInactiveCustomers({ organizationId: session.organizationId });
    return ok({
      success: true,
      message: `Found ${inactiveCustomers.length} customers that would be marked as inactive`,
      count: inactiveCustomers.length,
      customers: inactiveCustomers.map((c) => ({ id: c.id, ...toSummary(c) })),
    });
  }
);
