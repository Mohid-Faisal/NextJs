import { prisma } from "@/lib/prisma";
import { createHandler, ok } from "@/lib/api/handler";
import { orgWhere } from "@/lib/core/tenant";
import { matchZoneQuery } from "@/lib/rates/zonesAndRatesUtils";
import {
  ensureZoneIsActiveColumn,
  normalizeZoneActive,
  ZONE_SELECT_BASE,
  ZONE_SELECT_WITH_ACTIVE,
} from "@/lib/rates/zoneSchemaGuard";

export const GET = createHandler(
  { errorMessage: "Failed to run zone & rate lookup" },
  async ({ session, searchParams }) => {
    const hasIsActive = await ensureZoneIsActiveColumn();
    const query = (searchParams.get("q") || "").trim();
    const serviceFilter = (searchParams.get("service") || "").trim().toLowerCase();
    const vendorFilter = (searchParams.get("vendor") || "").trim();
    const docType = (searchParams.get("docType") || "Non Document").trim();
    const weightRaw = searchParams.get("weight");
    const weight = weightRaw ? Number(weightRaw) : null;

    if (!query) {
      return ok({
        success: true,
        query: "",
        weight: null,
        docType,
        zoneMatches: [],
        rateMatches: [],
      });
    }

    const lookupWhere = orgWhere(session, {
      ...(serviceFilter ? { service: serviceFilter } : {}),
      OR: [
        { country: { contains: query } },
        { code: { contains: query } },
        { phoneCode: { contains: query } },
      ],
    });
    const candidates = hasIsActive
      ? (
          await prisma.zone.findMany({
            where: lookupWhere,
            select: ZONE_SELECT_WITH_ACTIVE,
            orderBy: [{ service: "asc" }, { country: "asc" }],
            take: 200,
          })
        ).map(normalizeZoneActive)
      : (
          await prisma.zone.findMany({
            where: lookupWhere,
            select: ZONE_SELECT_BASE,
            orderBy: [{ service: "asc" }, { country: "asc" }],
            take: 200,
          })
        ).map(normalizeZoneActive);

    const zoneMatches = matchZoneQuery(candidates, query).slice(0, 60);

    let rateMatches: Array<{
      id: number;
      vendor: string;
      service: string;
      zone: string;
      weight: number;
      price: number;
      docType: string;
    }> = [];

    const activeZoneMatches = zoneMatches.filter((zm) => zm.isActive !== false);
    if (activeZoneMatches.length > 0 && weight !== null && Number.isFinite(weight) && weight > 0) {
      // Find lowest weight slab >= requested weight per matched (service, zone)
      const uniquePairs = new Map<string, { service: string; zone: string }>();
      for (const zm of activeZoneMatches) {
        const key = `${zm.service.toLowerCase()}::${zm.zone.toLowerCase()}`;
        if (!uniquePairs.has(key)) uniquePairs.set(key, { service: zm.service, zone: zm.zone });
      }

      const rateRows = await prisma.rate.findMany({
        where: orgWhere(session, {
          ...(vendorFilter ? { vendor: vendorFilter } : {}),
          ...(docType && docType !== "all" ? { docType } : {}),
          weight: { gte: weight },
          OR: Array.from(uniquePairs.values()).map((p) => ({
            service: { equals: p.service },
            zone: { equals: p.zone },
          })),
        }),
        orderBy: [{ weight: "asc" }, { price: "asc" }],
        take: 300,
      });

      // Keep cheapest / smallest matching weight slab per (vendor, service, zone, docType)
      const best = new Map<string, (typeof rateRows)[number]>();
      for (const rr of rateRows) {
        const k = `${rr.vendor}::${rr.service.toLowerCase()}::${rr.zone.toLowerCase()}::${rr.docType}`;
        const existing = best.get(k);
        if (!existing || rr.weight < existing.weight || (rr.weight === existing.weight && rr.price < existing.price)) {
          best.set(k, rr);
        }
      }
      rateMatches = Array.from(best.values()).sort((a, b) => a.price - b.price);
    }

    return ok({
      success: true,
      query,
      weight: weight !== null && Number.isFinite(weight) && weight > 0 ? weight : null,
      docType,
      zoneMatches,
      rateMatches,
    });
  }
);
