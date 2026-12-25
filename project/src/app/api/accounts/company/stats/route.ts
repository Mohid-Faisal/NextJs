import { prisma } from "@/lib/prisma";
import { createHandler, ok } from "@/lib/api/handler";
import { orgWhere } from "@/lib/core/tenant";
import { money } from "@/lib/core/format";

export const GET = createHandler(
  { permission: "view_revenue", errorMessage: "Failed to fetch company statistics" },
  async ({ session, searchParams }) => {
    const startDate = searchParams.get("startDate");
    const endDate = searchParams.get("endDate");
    const now = new Date();
    const dateFilter =
      startDate && endDate
        ? { createdAt: { gte: new Date(startDate), lte: new Date(endDate) } }
        : {
            createdAt: {
              gte: new Date(now.getFullYear(), now.getMonth(), 1),
              lte: new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59),
            },
          };

    const sumFor = (or: any[]) =>
      prisma.payment
        .aggregate({ where: orgWhere(session, { ...dateFilter, OR: or }), _sum: { amount: true } })
        .then((r) => money(r._sum.amount));

    const [cashIn, cashOut, bankIn, bankOut] = await Promise.all([
      sumFor([
        { mode: "CASH", transactionType: "INCOME" },
        { transactionType: "TRANSFER", description: { contains: "Bank to Cash" } },
      ]),
      sumFor([
        { mode: "CASH", transactionType: "EXPENSE" },
        { mode: "CASH", transactionType: "ADJUSTMENT" },
        { transactionType: "TRANSFER", description: { contains: "Cash to Bank" } },
      ]),
      sumFor([
        { mode: "BANK_TRANSFER", transactionType: "INCOME" },
        { transactionType: "TRANSFER", description: { contains: "Cash to Bank" } },
      ]),
      sumFor([
        { mode: "BANK_TRANSFER", transactionType: "EXPENSE" },
        { mode: "BANK_TRANSFER", transactionType: "ADJUSTMENT" },
        { transactionType: "TRANSFER", description: { contains: "Bank to Cash" } },
      ]),
    ]);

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
