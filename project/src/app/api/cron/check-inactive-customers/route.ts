import { prisma } from "@/lib/prisma";
import { createHandler, ok } from "@/lib/api/handler";
import { findInactiveCustomers } from "@/lib/customers/inactiveDetection";

export const GET = createHandler(
  { auth: "cron", errorMessage: "Failed to check inactive customers" },
  async () => {
    const { inactiveCustomers } = await findInactiveCustomers();
    const timestamp = new Date().toISOString();

    if (inactiveCustomers.length === 0) {
      return ok({ success: true, message: "No inactive customers found", customersMarkedInactive: 0, timestamp });
    }

    const updateResult = await prisma.customers.updateMany({
      where: { id: { in: inactiveCustomers.map((c) => c.id) } },
      data: { ActiveStatus: "Inactive" },
    });

    return ok({
      success: true,
      message: `${updateResult.count} customers have been marked as inactive`,
      customersMarkedInactive: updateResult.count,
      customers: inactiveCustomers.map((c) => ({
        companyName: c.CompanyName,
        personName: c.PersonName,
        email: c.Email,
        lastShipmentDate: c.lastShipmentDate ? c.lastShipmentDate.toISOString().split("T")[0] : "No shipments found",
        customerSince: c.createdAt.toISOString().split("T")[0],
      })),
      timestamp,
    });
  }
);
