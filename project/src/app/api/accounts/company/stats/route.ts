import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { createHandler, ok } from "@/lib/api/handler";

export const GET = createHandler(
  { permission: "view_revenue", errorMessage: "Failed to fetch company statistics" },
  async ({ session, searchParams }) => {
    const startDate = searchParams.get("startDate");
    const endDate = searchParams.get("endDate");
    const now = new Date();
    const gte = startDate && endDate ? new Date(startDate) : new Date(now.getFullYear(), now.getMonth(), 1);
    const lte =
      startDate && endDate
        ? new Date(endDate)
        : new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59);
    const dateFilter = { createdAt: { gte, lte } };

    type StatsRow = {
      cashIn: unknown;
      cashOut: unknown;
      bankIn: unknown;
      bankOut: unknown;
    };

    const [row] = await prisma.$queryRaw<StatsRow[]>(Prisma.sql`
      SELECT
        COALESCE(SUM(CASE WHEN (mode = 'CASH' AND transactionType = 'INCOME') OR (transactionType = 'TRANSFER' AND description LIKE '%Bank to Cash%') THEN amount ELSE 0 END), 0) AS cashIn,
        COALESCE(SUM(CASE WHEN (mode = 'CASH' AND transactionType IN ('EXPENSE', 'ADJUSTMENT')) OR (transactionType = 'TRANSFER' AND description LIKE '%Cash to Bank%') THEN amount ELSE 0 END), 0) AS cashOut,
        COALESCE(SUM(CASE WHEN (mode = 'BANK_TRANSFER' AND transactionType = 'INCOME') OR (transactionType = 'TRANSFER' AND description LIKE '%Cash to Bank%') THEN amount ELSE 0 END), 0) AS bankIn,
        COALESCE(SUM(CASE WHEN (mode = 'BANK_TRANSFER' AND transactionType IN ('EXPENSE', 'ADJUSTMENT')) OR (transactionType = 'TRANSFER' AND description LIKE '%Bank to Cash%') THEN amount ELSE 0 END), 0) AS bankOut
      FROM \`Payment\`
      WHERE organizationId = ${session.organizationId}
        AND createdAt >= ${gte}
        AND createdAt <= ${lte}
    `);

    const cashIn = Number(row?.cashIn) || 0;
    const cashOut = Number(row?.cashOut) || 0;
    const bankIn = Number(row?.bankIn) || 0;
    const bankOut = Number(row?.bankOut) || 0;

    return ok({
      success: true,
      stats: {
        cash: { inflow: cashIn, outflow: cashOut, net: cashIn - cashOut },
        bank: { inflow: bankIn, outflow: bankOut, net: bankIn - bankOut },
        total: { inflow: cashIn + bankIn, outflow: cashOut + bankOut, net: cashIn + bankIn - (cashOut + bankOut) },
      },
      dateRange: dateFilter,
    });
  }
);
