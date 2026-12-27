import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { createHandler, ok } from "@/lib/api/handler";
import { orgWhere } from "@/lib/core/tenant";
import { money, parseListPaging } from "@/lib/core/format";
import { buildCountrySearchOr, resolveListSort } from "@/lib/rates/parser";

const SORT_FIELDS = [
  "id", "CompanyName", "PersonName", "Phone", "City",
  "Country", "ActiveStatus", "createdAt", "currentBalance",
] as const;

type RecentShipmentRow = {
  id: number;
  senderName: string;
  trackingId: string | null;
  recipientName: string;
  destination: string;
  totalCost: unknown;
  shipmentDate: Date;
  deliveryStatus: string | null;
  invoiceStatus: string | null;
};

const UNION_CHUNK_SIZE = 50;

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

  const companyNames = Array.from(
    new Set(
      customers
        .map((c) => c.CompanyName)
        .filter((n): n is string => typeof n === "string" && n.length > 0)
    )
  );

  const sentCountByKey = new Map<string, number>();
  const sentValueByKey = new Map<string, number>();
  const receivedCountByKey = new Map<string, number>();
  const uniqueRecipByKey = new Map<string, string[]>();
  const recentByKey = new Map<string, Array<{
    id: number;
    trackingId: string | null;
    recipientName: string;
    destination: string;
    totalCost: number;
    shipmentDate: Date;
    deliveryStatus: string | null;
    invoiceStatus: string | null;
  }>>();

  if (companyNames.length > 0) {
    const orgId = session.organizationId;
    const recentChunks: Array<Promise<RecentShipmentRow[]>> = [];
    for (let i = 0; i < companyNames.length; i += UNION_CHUNK_SIZE) {
      const slice = companyNames.slice(i, i + UNION_CHUNK_SIZE);
      const branches = slice.map(
        (name) => Prisma.sql`(
          SELECT id, senderName, trackingId, recipientName, destination, totalCost, shipmentDate, deliveryStatus, invoiceStatus
          FROM Shipment
          WHERE organizationId = ${orgId} AND senderName = ${name}
          ORDER BY shipmentDate DESC, id DESC
          LIMIT 5
        )`
      );
      recentChunks.push(prisma.$queryRaw<RecentShipmentRow[]>(Prisma.join(branches, " UNION ALL ")));
    }

    const [sentAgg, receivedAgg, uniquePairs, ...recentResults] = await Promise.all([
      prisma.shipment.groupBy({
        by: ["senderName"],
        where: orgWhere(session, { senderName: { in: companyNames } }),
        _count: { _all: true },
        _sum: { totalCost: true },
      }),
      prisma.shipment.groupBy({
        by: ["recipientName"],
        where: orgWhere(session, { recipientName: { in: companyNames } }),
        _count: { _all: true },
      }),
      prisma.shipment.groupBy({
        by: ["senderName", "recipientName"],
        where: orgWhere(session, { senderName: { in: companyNames } }),
      }),
      ...recentChunks,
    ]);

    for (const row of sentAgg) {
      if (!row.senderName) continue;
      const k = row.senderName.toLowerCase();
      sentCountByKey.set(k, (sentCountByKey.get(k) ?? 0) + row._count._all);
      sentValueByKey.set(k, (sentValueByKey.get(k) ?? 0) + money(row._sum.totalCost));
    }
    for (const row of receivedAgg) {
      if (!row.recipientName) continue;
      const k = row.recipientName.toLowerCase();
      receivedCountByKey.set(k, (receivedCountByKey.get(k) ?? 0) + row._count._all);
    }
    const recipSets = new Map<string, Set<string>>();
    for (const row of uniquePairs) {
      if (!row.senderName) continue;
      const k = row.senderName.toLowerCase();
      let set = recipSets.get(k);
      if (!set) {
        set = new Set<string>();
        recipSets.set(k, set);
      }
      set.add(row.recipientName);
    }
    for (const [k, set] of recipSets) {
      uniqueRecipByKey.set(k, Array.from(set));
    }
    for (const rows of recentResults) {
      for (const s of rows) {
        const k = (s.senderName || "").toLowerCase();
        const entry = {
          id: s.id,
          trackingId: s.trackingId,
          recipientName: s.recipientName,
          destination: s.destination,
          totalCost: money(s.totalCost),
          shipmentDate: s.shipmentDate,
          deliveryStatus: s.deliveryStatus,
          invoiceStatus: s.invoiceStatus,
        };
        const list = recentByKey.get(k);
        if (list) list.push(entry);
        else recentByKey.set(k, [entry]);
      }
    }
    for (const list of recentByKey.values()) {
      if (list.length > 1) {
        list.sort((a, b) => new Date(b.shipmentDate).getTime() - new Date(a.shipmentDate).getTime() || b.id - a.id);
      }
      if (list.length > 5) list.length = 5;
    }
  }

  const enriched = customers.map((c) => {
    const k = (c.CompanyName || "").toLowerCase();
    const sentCount = k ? (sentCountByKey.get(k) ?? 0) : 0;
    return {
      ...c,
      shipmentCount: sentCount,
      sentCount,
      receivedCount: k ? (receivedCountByKey.get(k) ?? 0) : 0,
      uniqueRecipients: k ? (uniqueRecipByKey.get(k) ?? []) : [],
      totalShipmentValue: k ? (sentValueByKey.get(k) ?? 0) : 0,
      recentShipments: k ? (recentByKey.get(k) ?? []) : [],
    };
  });

  return ok({ customers: enriched, total, grandTotal, withBalanceTotal, activeTotal, inactiveTotal });
});
