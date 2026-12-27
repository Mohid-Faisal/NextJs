import { Country } from "country-state-city";
import { prisma } from "@/lib/prisma";
import { createHandler, ok } from "@/lib/api/handler";
import { orgWhere } from "@/lib/core/tenant";
import { parseListPaging } from "@/lib/core/format";
import { resolveCountryName } from "@/lib/core/geo";

const SEARCH_FIELDS = [
  "trackingId", "referenceNumber", "invoiceNumber", "agency", "office",
  "senderName", "senderAddress", "recipientName", "recipientAddress",
  "destination", "deliveryTime", "invoiceStatus", "deliveryStatus",
  "shippingMode", "packaging", "vendor", "serviceMode", "packageDescription",
] as const;

const COUNTRIES_INDEX = Country.getAllCountries().map((c) => ({
  nameLower: c.name.toLowerCase(),
  isoLower: c.isoCode.toLowerCase(),
  isoCode: c.isoCode,
}));

const SHIPMENT_LIST_SELECT = {
  id: true,
  organizationId: true,
  trackingId: true,
  invoiceNumber: true,
  senderName: true,
  recipientName: true,
  destination: true,
  deliveryTime: true,
  invoiceStatus: true,
  deliveryStatus: true,
  shippingMode: true,
  packaging: true,
  vendor: true,
  serviceMode: true,
  amount: true,
  weight: true,
  length: true,
  width: true,
  height: true,
  totalWeight: true,
  totalCost: true,
  cosPending: true,
  packages: true,
  calculatedValues: true,
  shipmentDate: true,
  createdAt: true,
  invoices: { where: { profile: "Customer" }, select: { id: true, status: true } },
} as const;

type PartyGeo = { city: string; country: string };

function buildPartyGeoMap(
  rows: Array<{ CompanyName: string | null; PersonName: string | null; City: string | null; Country: string | null }>
): Map<string, PartyGeo> {
  const map = new Map<string, PartyGeo>();
  for (const r of rows) {
    const info = { city: r.City?.trim() || "", country: resolveCountryName(r.Country) };
    if (r.CompanyName) map.set(r.CompanyName.toLowerCase(), info);
    if (r.PersonName) map.set(r.PersonName.toLowerCase(), info);
  }
  return map;
}

export const GET = createHandler(
  { permission: "view_shipments", errorMessage: "Failed to fetch shipments" },
  async ({ session, searchParams }) => {
    const { take, skip } = parseListPaging(searchParams, 10);
    const status = searchParams.get("status") || undefined;
    const invoiceStatus = searchParams.get("invoiceStatus") || undefined;
    const cosPendingParam = searchParams.get("cosPending");
    const search = searchParams.get("search")?.trim() || "";
    const fromDate = searchParams.get("fromDate");
    const toDate = searchParams.get("toDate");
    const type = searchParams.get("type") || undefined;
    const agency = searchParams.get("agency");
    const sortField = searchParams.get("sortField");
    const sortOrder = (searchParams.get("sortOrder") as "asc" | "desc") || "desc";

    const where: Record<string, any> = { ...orgWhere(session) };
    if (status) where.deliveryStatus = status;
    if (invoiceStatus) where.invoiceStatus = invoiceStatus;
    if (cosPendingParam === "true") where.cosPending = true;
    if (agency && agency !== "All") where.agency = agency;
    if (fromDate || toDate) {
      where.shipmentDate = {
        ...(fromDate ? { gte: new Date(fromDate) } : {}),
        ...(toDate ? { lte: new Date(toDate) } : {}),
      };
    }

    const andConditions: any[] = [];
    if (search) {
      const q = search.toLowerCase();
      const countryCodes = COUNTRIES_INDEX
        .filter((c) => c.nameLower.includes(q) || c.isoLower.includes(q))
        .map((c) => c.isoCode);
      const searchOr: any[] = SEARCH_FIELDS.map((field) => ({ [field]: { contains: search } }));
      if (countryCodes.length > 0) searchOr.push({ destination: { in: countryCodes } });
      andConditions.push({ OR: searchOr });
    }

    if (type === "domestic") {
      andConditions.push({ OR: [{ destination: { equals: "PK" } }, { destination: { equals: "Pakistan" } }] });
    } else if (type === "international") {
      andConditions.push({
        AND: ["PK", "Pakistan", "pk", "pakistan", "PAKISTAN"].map((v) => ({ destination: { not: v } })),
      });
    }
    if (andConditions.length > 0) where.AND = andConditions;

    const orderBy = sortField ? { [sortField]: sortOrder } : { shipmentDate: "desc" as const };
    const { deliveryStatus: _ds, ...baseWhereNoStatus } = where;
    void _ds;

    const [shipments, statusGroups, sumResult, pendingCosCount] = await Promise.all([
      prisma.shipment.findMany({
        skip,
        take,
        where,
        orderBy,
        select: SHIPMENT_LIST_SELECT,
      }),
      prisma.shipment.groupBy({
        by: ["deliveryStatus"],
        where: baseWhereNoStatus,
        _count: { _all: true },
      }),
      prisma.shipment.aggregate({ where, _sum: { totalCost: true } }),
      prisma.shipment.count({ where: orgWhere(session, { cosPending: true }) }),
    ]);

    const statusCountMap = new Map(statusGroups.map((g) => [g.deliveryStatus ?? "", g._count._all]));
    const grandTotal = statusGroups.reduce((s, g) => s + g._count._all, 0);
    const total = status ? (statusCountMap.get(status) ?? 0) : grandTotal;

    const senderNames = Array.from(new Set(shipments.map((s) => s.senderName).filter(Boolean)));
    const recipientNames = Array.from(new Set(shipments.map((s) => s.recipientName).filter(Boolean)));

    const [matchedCustomers, matchedRecipients] = await Promise.all([
      senderNames.length > 0
        ? prisma.customers.findMany({
            where: orgWhere(session, {
              OR: [{ CompanyName: { in: senderNames } }, { PersonName: { in: senderNames } }],
            }),
            select: { CompanyName: true, PersonName: true, City: true, Country: true },
          })
        : Promise.resolve([]),
      recipientNames.length > 0
        ? prisma.recipients.findMany({
            where: orgWhere(session, {
              OR: [{ CompanyName: { in: recipientNames } }, { PersonName: { in: recipientNames } }],
            }),
            select: { CompanyName: true, PersonName: true, City: true, Country: true },
          })
        : Promise.resolve([]),
    ]);

    const customerMap = buildPartyGeoMap(matchedCustomers);
    const recipientMap = buildPartyGeoMap(matchedRecipients);

    const enrichedShipments = shipments.map((s) => {
      const originMatch = customerMap.get((s.senderName || "").toLowerCase());
      const destMatch = recipientMap.get((s.recipientName || "").toLowerCase());
      return {
        ...s,
        originCity: originMatch?.city || "",
        originCountry: originMatch?.country || "",
        destinationCity: destMatch?.city || "",
        destinationCountry: destMatch?.country || resolveCountryName(s.destination),
      };
    });

    return ok({
      shipments: enrichedShipments,
      total,
      grandTotal,
      bookedCount: statusCountMap.get("Booked") ?? 0,
      inTransitCount: statusCountMap.get("In Transit") ?? 0,
      deliveredCount: statusCountMap.get("Delivered") ?? 0,
      cancelledCount: statusCountMap.get("Cancelled") ?? 0,
      pendingCosCount,
      totalValue: Number(sumResult._sum.totalCost || 0),
    });
  }
);
