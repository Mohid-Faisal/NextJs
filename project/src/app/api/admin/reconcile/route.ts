import { prisma } from "@/lib/prisma";
import { createHandler, HttpError, ok } from "@/lib/api/handler";
import { money, round2 } from "@/lib/core/format";
import { reconcileInvoiceJournalEntries } from "@/lib/accounts/reconcileInvoiceJournalEntries";

function computeDrifts(
  parties: Array<{ id: number; CompanyName: string; currentBalance: unknown }>,
  aggRows: Array<{ id: number; type: string; amount: unknown }>,
  positiveType: "CREDIT" | "DEBIT"
) {
  const delta = new Map<number, number>();
  for (const row of aggRows) {
    const amt = money(row.amount);
    delta.set(row.id, (delta.get(row.id) ?? 0) + (row.type === positiveType ? amt : -amt));
  }
  return parties
    .map((p) => {
      const storedBalance = money(p.currentBalance);
      const computedBalance = round2(delta.get(p.id) ?? 0);
      return { id: p.id, name: p.CompanyName, storedBalance, computedBalance, drift: round2(storedBalance - computedBalance) };
    })
    .filter((d) => Math.abs(d.drift) > 0.01);
}

/** Super-admin ledger balance drift check for one organization. */
export const GET = createHandler(
  { auth: "superAdmin", errorMessage: "Reconciliation failed" },
  async ({ searchParams }) => {
    const organizationId = parseInt(searchParams.get("organizationId") ?? "", 10);
    if (!Number.isFinite(organizationId)) throw new HttpError(400, "organizationId query parameter required");

    const [customers, customerAgg, vendors, vendorAgg] = await Promise.all([
      prisma.customers.findMany({ where: { organizationId }, select: { id: true, CompanyName: true, currentBalance: true } }),
      prisma.customerTransaction.groupBy({ by: ["customerId", "type"], where: { organizationId }, _sum: { amount: true } }),
      prisma.vendors.findMany({ where: { organizationId }, select: { id: true, CompanyName: true, currentBalance: true } }),
      prisma.vendorTransaction.groupBy({ by: ["vendorId", "type"], where: { organizationId }, _sum: { amount: true } }),
    ]);

    const customerDrifts = computeDrifts(
      customers,
      customerAgg.map((r) => ({ id: r.customerId, type: r.type, amount: r._sum.amount })),
      "CREDIT"
    );
    const vendorDrifts = computeDrifts(
      vendors,
      vendorAgg.map((r) => ({ id: r.vendorId, type: r.type, amount: r._sum.amount })),
      "DEBIT"
    );

    return ok({
      success: true,
      organizationId,
      checkedAt: new Date().toISOString(),
      summary: {
        customersChecked: customers.length,
        customersWithDrift: customerDrifts.length,
        vendorsChecked: vendors.length,
        vendorsWithDrift: vendorDrifts.length,
      },
      customerDrifts,
      vendorDrifts,
    });
  }
);

/** Super-admin explicit trigger for invoice <-> journal-entry reconciliation. */
export const POST = createHandler(
  { auth: "superAdmin", errorMessage: "Invoice journal reconciliation failed" },
  async ({ req, searchParams }) => {
    const body = (await req.json().catch(() => ({}))) as { organizationId?: number | string };
    const organizationId = parseInt(String(body.organizationId ?? searchParams.get("organizationId") ?? ""), 10);
    if (!Number.isFinite(organizationId)) throw new HttpError(400, "organizationId is required");

    const org = await prisma.organization.findUnique({ where: { id: organizationId }, select: { id: true } });
    if (!org) throw new HttpError(404, "Organization not found");

    const result = await reconcileInvoiceJournalEntries(
      { organizationId } as Parameters<typeof reconcileInvoiceJournalEntries>[0]
    );
    return ok({ success: true, organizationId, ...result });
  }
);
