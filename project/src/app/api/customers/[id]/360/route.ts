import { prisma } from "@/lib/prisma";
import { createHandler, fail, ok } from "@/lib/api/handler";
import { creditNoteOrgFilter, orgWhere } from "@/lib/core/tenant";
import { generateVendorInvoiceNumber, money } from "@/lib/core/format";
import { buildCustomer360Analytics, resolvePeriodBounds } from "@/lib/customers/customer360";

const ORG_REV_CACHE_TTL_MS = 60 * 1000;
type OrgRevEntry = { expiresAt: number; rows: Array<{ name: string; revenue: number }>; totalRevenue: number };
const orgRevenueCache = new Map<number, OrgRevEntry>();

async function getOrgRevenueRankings(session: Parameters<typeof orgWhere>[0]): Promise<OrgRevEntry> {
  const cached = orgRevenueCache.get(session.organizationId);
  if (cached && cached.expiresAt > Date.now()) return cached;

  const groups = await prisma.shipment.groupBy({
    by: ["senderName"],
    where: orgWhere(session),
    _sum: { totalCost: true },
  });
  const rows = groups
    .filter((g) => Boolean((g.senderName || "").trim()))
    .map((g) => ({ name: (g.senderName || "").trim(), revenue: money(g._sum.totalCost) }))
    .sort((a, b) => b.revenue - a.revenue);
  const totalRevenue = rows.reduce((s, g) => s + g.revenue, 0);
  const entry: OrgRevEntry = { expiresAt: Date.now() + ORG_REV_CACHE_TTL_MS, rows, totalRevenue };
  if (orgRevenueCache.size > 500) orgRevenueCache.clear();
  orgRevenueCache.set(session.organizationId, entry);
  return entry;
}

export const GET = createHandler(
  { permission: "view_customers", parseIdParam: "id", errorMessage: "Failed to load Customer 360° profile" },
  async ({ session, id: customerId, searchParams }) => {
    const period = resolvePeriodBounds(
      searchParams.get("period") || "12m",
      searchParams.get("fromDate"),
      searchParams.get("toDate")
    );

    const [customer, organization] = await Promise.all([
      prisma.customers.findFirst({ where: orgWhere(session, { id: customerId }) }),
      prisma.organization.findUnique({ where: { id: session.organizationId }, select: { name: true, currency: true } }),
    ]);
    if (!customer) return fail("Customer not found", 404);

    const companyName = (customer.CompanyName || "").trim();
    const currency = organization?.currency || "PKR";

    const [allShipments, customerInvoices, payments, creditNotes, transactions, orgCustomerCount, orgRevenueGroups] =
      await Promise.all([
        companyName
          ? prisma.shipment.findMany({
              where: orgWhere(session, { OR: [{ senderName: companyName }, { recipientName: companyName }] }),
              select: {
                id: true, trackingId: true, invoiceNumber: true, referenceNumber: true,
                senderName: true, recipientName: true, destination: true, deliveryStatus: true,
                trackingStatus: true, invoiceStatus: true, shippingMode: true, packaging: true,
                vendor: true, serviceMode: true, weight: true, totalWeight: true, totalPackages: true,
                amount: true, totalCost: true, cos: true, shipmentDate: true, createdAt: true,
              },
              orderBy: { shipmentDate: "desc" },
              take: 2500,
            })
          : Promise.resolve([]),
        prisma.invoice.findMany({
          where: orgWhere(session, { customerId, profile: "Customer" }),
          select: {
            id: true, invoiceNumber: true, invoiceDate: true, trackingNumber: true, destination: true,
            weight: true, profile: true, status: true, totalAmount: true, currency: true,
            shipmentId: true, createdAt: true, allocations: { select: { amount: true, paymentId: true } },
          },
          orderBy: { invoiceDate: "desc" },
          take: 1500,
        }),
        prisma.payment.findMany({
          where: orgWhere(session, {
            transactionType: "INCOME",
            OR: [{ fromCustomerId: customerId }, ...(companyName ? [{ fromCustomer: companyName }] : [])],
          }),
          select: {
            id: true, transactionType: true, category: true, date: true, amount: true, mode: true,
            reference: true, invoice: true, description: true,
            allocations: { select: { invoiceId: true, amount: true } },
          },
          orderBy: { date: "desc" },
          take: 1000,
        }),
        prisma.creditNote.findMany({
          where: { ...creditNoteOrgFilter(session), customerId },
          select: { id: true, creditNoteNumber: true, type: true, amount: true, date: true, description: true, currency: true, invoiceId: true },
          orderBy: { date: "desc" },
          take: 500,
        }),
        prisma.customerTransaction.findMany({
          where: orgWhere(session, { customerId }),
          select: { id: true, type: true, amount: true, description: true, reference: true, invoice: true, previousBalance: true, newBalance: true, createdAt: true },
          orderBy: { createdAt: "desc" },
          take: 1000,
        }),
        prisma.customers.count({ where: orgWhere(session) }),
        getOrgRevenueRankings(session),
      ]);

    const sentShipments = allShipments.filter((s) => s.senderName === companyName);
    const receivedShipments = allShipments.filter((s) => s.recipientName === companyName);

    const shipmentIds = Array.from(
      new Set([...sentShipments.map((s) => s.id), ...customerInvoices.map((inv) => inv.shipmentId).filter((sid): sid is number => sid != null)])
    );
    const vendorInvMap = new Map<string, string>();
    for (const inv of customerInvoices) vendorInvMap.set(generateVendorInvoiceNumber(inv.invoiceNumber), inv.invoiceNumber);
    for (const sh of sentShipments) if (sh.invoiceNumber) vendorInvMap.set(generateVendorInvoiceNumber(sh.invoiceNumber), sh.invoiceNumber);
    const vendorInvNumbers = Array.from(vendorInvMap.keys());

    const vendorInvoices = shipmentIds.length > 0 || vendorInvNumbers.length > 0
      ? await prisma.invoice.findMany({
          where: orgWhere(session, {
            profile: "Vendor",
            status: { not: "Cancelled" },
            OR: [
              ...(shipmentIds.length > 0 ? [{ shipmentId: { in: shipmentIds.slice(0, 1500) } }] : []),
              ...(vendorInvNumbers.length > 0 ? [{ invoiceNumber: { in: vendorInvNumbers.slice(0, 1500) } }] : []),
            ],
          }),
          select: { invoiceNumber: true, shipmentId: true, totalAmount: true },
        })
      : [];

    const vendorCostByShipmentId = new Map<number, number>();
    const vendorCostByCustomerInvoiceNumber = new Map<string, number>();
    for (const vInv of vendorInvoices) {
      const amt = money(vInv.totalAmount);
      if (vInv.shipmentId != null) vendorCostByShipmentId.set(vInv.shipmentId, amt);
      const cInvNo = vendorInvMap.get(vInv.invoiceNumber);
      if (cInvNo) vendorCostByCustomerInvoiceNumber.set(cInvNo, amt);
    }

    const orgTotalRevenue = orgRevenueGroups.totalRevenue;
    const rankIdx = orgRevenueGroups.rows.findIndex((g) => g.name.toLowerCase() === companyName.toLowerCase());

    const payload = buildCustomer360Analytics({
      customer, currency, period, sentShipments, receivedShipments, customerInvoices,
      vendorCostByShipmentId, vendorCostByCustomerInvoiceNumber, payments, creditNotes,
      transactions, orgRank: rankIdx >= 0 ? rankIdx + 1 : null, orgCustomerCount, orgTotalRevenue,
    });

    return ok({
      ...payload,
      organization: { name: organization?.name || "", currency },
      generatedAt: new Date().toISOString(),
    });
  }
);
