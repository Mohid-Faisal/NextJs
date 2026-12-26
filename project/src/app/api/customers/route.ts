import { prisma } from "@/lib/prisma";
import { createHandler, ok } from "@/lib/api/handler";
import { orgWhere } from "@/lib/core/tenant";
import { parseListPaging } from "@/lib/core/format";
import { buildCountrySearchOr, resolveListSort } from "@/lib/rates/parser";

const SORT_FIELDS = [
  "id", "CompanyName", "PersonName", "Phone", "City",
  "Country", "ActiveStatus", "createdAt", "currentBalance",
] as const;

export const GET = createHandler({ permission: "view_customers" }, async ({ session, searchParams }) => {
  const { take, skip } = parseListPaging(searchParams, 10);
  const status = searchParams.get("status") || undefined;
  const search = searchParams.get("search")?.trim() || "";
  const onlyWithBalance = searchParams.get("onlyWithBalance") === "true";

  const where = orgWhere(session, {
    ...(status ? { ActiveStatus: status } : {}),
    ...(onlyWithBalance ? { currentBalance: { not: 0 } } : {}),
    ...(search ? { OR: buildCountrySearchOr(search, ["CompanyName", "PersonName", "Phone", "City", "Country"]) } : {}),
  });

  const isFiltered = Boolean(status || onlyWithBalance || search);
  const [customers, filteredTotal, statusGroups, withBalanceTotal] = await Promise.all([
    prisma.customers.findMany({ where, orderBy: resolveListSort(searchParams, SORT_FIELDS), skip, take }),
    isFiltered ? prisma.customers.count({ where }) : Promise.resolve(-1),
    prisma.customers.groupBy({ by: ["ActiveStatus"], where: orgWhere(session), _count: { _all: true } }),
    prisma.customers.count({ where: orgWhere(session, { currentBalance: { not: 0 } }) }),
  ]);

  let grandTotal = 0;
  let activeTotal = 0;
  let inactiveTotal = 0;
  for (const g of statusGroups) {
    grandTotal += g._count._all;
    if (g.ActiveStatus === "Active") activeTotal = g._count._all;
    else if (g.ActiveStatus === "Inactive") inactiveTotal = g._count._all;
  }
  const total = isFiltered ? filteredTotal : grandTotal;

  const companyNames = customers
    .map((c) => c.CompanyName)
    .filter((n): n is string => typeof n === "string" && n.length > 0);

  const allShipments = companyNames.length > 0
    ? await prisma.shipment.findMany({
        where: orgWhere(session, { OR: [{ senderName: { in: companyNames } }, { recipientName: { in: companyNames } }] }),
        select: {
          id: true, trackingId: true, senderName: true, recipientName: true,
          destination: true, totalCost: true, shipmentDate: true, deliveryStatus: true, invoiceStatus: true,
        },
        orderBy: { shipmentDate: "desc" },
      })
    : [];

  const bySender = new Map<string, typeof allShipments>();
  const receivedBy = new Map<string, number>();
  for (const s of allShipments) {
    if (s.senderName) {
      const list = bySender.get(s.senderName);
      if (list) list.push(s);
      else bySender.set(s.senderName, [s]);
    }
    if (s.recipientName) receivedBy.set(s.recipientName, (receivedBy.get(s.recipientName) ?? 0) + 1);
  }

  const enriched = customers.map((c) => {
    const shipments = (c.CompanyName && bySender.get(c.CompanyName)) || [];
    const receivedCount = (c.CompanyName && receivedBy.get(c.CompanyName)) || 0;
    return {
      ...c,
      shipmentCount: shipments.length,
      sentCount: shipments.length,
      receivedCount,
      uniqueRecipients: [...new Set(shipments.map((s) => s.recipientName))],
      totalShipmentValue: shipments.reduce((sum, s) => sum + Number(s.totalCost || 0), 0),
      recentShipments: shipments.slice(0, 5).map((s) => ({
        id: s.id,
        trackingId: s.trackingId,
        recipientName: s.recipientName,
        destination: s.destination,
        totalCost: s.totalCost,
        shipmentDate: s.shipmentDate,
        deliveryStatus: s.deliveryStatus,
        invoiceStatus: s.invoiceStatus,
      })),
    };
  });

  return ok({ customers: enriched, total, grandTotal, withBalanceTotal, activeTotal, inactiveTotal });
});
