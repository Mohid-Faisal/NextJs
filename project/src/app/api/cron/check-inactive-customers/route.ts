import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireCronSecret } from "@/lib/auth/cronAuth";
import { findInactiveCustomers } from "@/lib/customers/inactiveDetection";

export async function GET(request: NextRequest) {
  try {
    console.log("🕐 Cron job: Starting inactive customer check...");

    // SECURITY: mandatory secret check. This job writes to every tenant's
    // customer records, so it must never be publicly callable.
    const denied = requireCronSecret(request);
    if (denied) return denied;

    const { inactiveCustomers, oneYearAgo } = await findInactiveCustomers();

    console.log(
      "📅 Checking active customers created before / with no shipments since:",
      oneYearAgo.toISOString()
    );
    console.log(
      `📊 Found ${inactiveCustomers.length} customers to mark as inactive`
    );

    if (inactiveCustomers.length === 0) {
      return NextResponse.json({
        success: true,
        message: "No inactive customers found",
        customersMarkedInactive: 0,
        timestamp: new Date().toISOString(),
      });
    }

    const customerIds = inactiveCustomers.map((customer) => customer.id);

    const updateResult = await prisma.customers.updateMany({
      where: {
        id: {
          in: customerIds,
        },
      },
      data: {
        ActiveStatus: "Inactive",
      },
    });

    console.log(`✅ Updated ${updateResult.count} customers to inactive status`);

    const customerDetails = inactiveCustomers.map((customer) => ({
      companyName: customer.CompanyName,
      personName: customer.PersonName,
      email: customer.Email,
      lastShipmentDate: customer.lastShipmentDate
        ? customer.lastShipmentDate.toISOString().split("T")[0]
        : "No shipments found",
      customerSince: customer.createdAt.toISOString().split("T")[0],
    }));

    return NextResponse.json({
      success: true,
      message: `${updateResult.count} customers have been marked as inactive`,
      customersMarkedInactive: updateResult.count,
      customers: customerDetails,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error("❌ Error in cron job for inactive customers:", error);
    return NextResponse.json(
      {
        success: false,
        message: "Failed to check inactive customers",
        error: error instanceof Error ? error.message : "Unknown error",
        timestamp: new Date().toISOString(),
      },
      { status: 500 }
    );
  }
}
