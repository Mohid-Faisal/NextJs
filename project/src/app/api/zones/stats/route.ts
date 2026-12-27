import { prisma } from "@/lib/prisma";
import { createHandler, ok } from "@/lib/api/handler";
import { orgWhere } from "@/lib/core/tenant";
import { naturalZoneCompare, round1 } from "@/lib/rates/zonesAndRatesUtils";

export const GET = createHandler(
  { errorMessage: "Failed to load zones and rates analytics" },
  async ({ session }) => {
    const base = orgWhere(session, {});

    const orgId = session.organizationId;

    const [
      serviceModes,
      zoneAggRows,
      zoneCountryTotalRows,
      zoneFiles,
      zoneUploads,
      rateRows,
      rateFiles,
      rateGroupsByVendor,
      docTypeGroups,
      zoneBucketGroups,
      rateZoneCombos,
      rateDocCombos,
    ] = await Promise.all([
      prisma.serviceMode.findMany({
        where: base,
        select: { id: true, name: true },
        orderBy: { name: "asc" },
      }),
      prisma.$queryRaw<
        Array<{
          svcLower: string;
          displayName: string;
          cnt: bigint | number;
          countries: bigint | number;
          zones: bigint | number;
        }>
      >`
        SELECT
          LOWER(service) AS svcLower,
          MIN(service) AS displayName,
          COUNT(*) AS cnt,
          COUNT(DISTINCT CASE WHEN country IS NOT NULL AND country <> '' THEN LOWER(country) END) AS countries,
          COUNT(DISTINCT CASE WHEN zone IS NOT NULL AND zone <> '' THEN zone END) AS zones
        FROM Zone
        WHERE organizationId = ${orgId}
        GROUP BY LOWER(service)
      `,
      prisma.$queryRaw<Array<{ uniqueCountries: bigint | number }>>`
        SELECT COUNT(DISTINCT LOWER(country)) AS uniqueCountries
        FROM Zone
        WHERE organizationId = ${orgId}
          AND country IS NOT NULL
          AND country <> ''
      `,
      prisma.filename.findMany({
        where: orgWhere(session, { fileType: "zone" }),
        select: { service: true, filename: true, uploadedAt: true },
      }),
      prisma.zoneUpload
        .findMany({
          where: base,
          select: { service: true, uploadedAt: true },
        })
        .catch(() => []),
      prisma.rate.groupBy({
        by: ["vendor", "service"],
        where: base,
        _count: { _all: true },
        _min: { weight: true, price: true },
        _max: { weight: true, price: true },
      }),
      prisma.filename.findMany({
        where: orgWhere(session, { fileType: "rate" }),
        select: { vendor: true, service: true, filename: true, uploadedAt: true },
      }),
      prisma.rate.groupBy({
        by: ["vendor"],
        where: base,
        _count: { _all: true },
      }),
      prisma.rate.groupBy({
        by: ["docType"],
        where: base,
        _count: { _all: true },
      }),
      prisma.zone.groupBy({
        by: ["zone"],
        where: base,
        _count: { _all: true },
      }),
      prisma.rate.findMany({
        where: base,
        select: { vendor: true, service: true, zone: true },
        distinct: ["vendor", "service", "zone"],
      }),
      prisma.rate.findMany({
        where: base,
        select: { vendor: true, service: true, docType: true },
        distinct: ["vendor", "service", "docType"],
      }),
    ]);

    // Build zone aggregates per service (lowercased)
    const serviceDisplayByLower = new Map<string, string>();
    for (const sm of serviceModes) {
      serviceDisplayByLower.set(sm.name.toLowerCase(), sm.name);
    }

    let totalZoneMappings = 0;
    const zoneAgg = new Map<
      string,
      { count: number; countries: number; zones: number; displayName: string }
    >();
    for (const row of zoneAggRows) {
      const count = Number(row.cnt ?? 0);
      totalZoneMappings += count;
      zoneAgg.set(row.svcLower, {
        count,
        countries: Number(row.countries ?? 0),
        zones: Number(row.zones ?? 0),
        displayName: serviceDisplayByLower.get(row.svcLower) || row.displayName,
      });
    }
    const totalCountries = Number(zoneCountryTotalRows[0]?.uniqueCountries ?? 0);

    const zoneFileMap = new Map<string, { filename: string; uploadedAt: string | null }>();
    let lastZoneUploadAt: Date | null = null;
    let latestZoneFile: string | null = null;
    for (const f of zoneFiles) {
      const svcLower = f.service.toLowerCase();
      const dt = f.uploadedAt ? new Date(f.uploadedAt) : null;
      zoneFileMap.set(svcLower, {
        filename: f.filename,
        uploadedAt: dt ? dt.toISOString() : null,
      });
      if (dt && (!lastZoneUploadAt || dt > lastZoneUploadAt)) {
        lastZoneUploadAt = dt;
        latestZoneFile = f.filename;
      }
    }
    for (const u of zoneUploads) {
      const svcLower = u.service.toLowerCase();
      const dt = u.uploadedAt ? new Date(u.uploadedAt) : null;
      if (!zoneFileMap.has(svcLower)) {
        zoneFileMap.set(svcLower, { filename: "", uploadedAt: dt ? dt.toISOString() : null });
      }
      if (dt && (!lastZoneUploadAt || dt > lastZoneUploadAt)) {
        lastZoneUploadAt = dt;
      }
    }

    // Linked vendors per service (lowercased)
    const vendorsBySvc = new Map<string, Set<string>>();
    for (const rg of rateRows) {
      const svcLower = rg.service.toLowerCase();
      let set = vendorsBySvc.get(svcLower);
      if (!set) {
        set = new Set();
        vendorsBySvc.set(svcLower, set);
      }
      set.add(rg.vendor);
    }

    // Merge ServiceMode list + any orphaned zone services
    const allServiceKeys = new Set<string>([
      ...serviceModes.map((sm) => sm.name.toLowerCase()),
      ...Array.from(zoneAgg.keys()),
    ]);

    const zoneServices = Array.from(allServiceKeys)
      .map((svcLower) => {
        const agg = zoneAgg.get(svcLower);
        const fMeta = zoneFileMap.get(svcLower);
        const displayName =
          serviceDisplayByLower.get(svcLower) || agg?.displayName || svcLower;
        return {
          service: svcLower,
          displayName,
          uploaded: Boolean(agg && agg.count > 0),
          count: agg?.count ?? 0,
          countries: agg?.countries ?? 0,
          zones: agg?.zones ?? 0,
          filename: fMeta?.filename || null,
          uploadedAt: fMeta?.uploadedAt ?? null,
          linkedVendors: Array.from(vendorsBySvc.get(svcLower) ?? []).sort((a, b) =>
            a.localeCompare(b)
          ),
        };
      })
      .sort((a, b) => a.displayName.localeCompare(b.displayName, undefined, { sensitivity: "base" }));

    // Build rate list metadata
    const rateFileMap = new Map<string, { filename: string; uploadedAt: string | null }>();
    let lastRateUploadAt: Date | null = null;
    let latestRateFile: string | null = null;
    for (const f of rateFiles) {
      const dt = f.uploadedAt ? new Date(f.uploadedAt) : null;
      rateFileMap.set(`${f.vendor}::${f.service}`, {
        filename: f.filename,
        uploadedAt: dt ? dt.toISOString() : null,
      });
      if (dt && (!lastRateUploadAt || dt > lastRateUploadAt)) {
        lastRateUploadAt = dt;
        latestRateFile = f.filename;
      }
    }

    const rateZonesByPair = new Map<string, Set<string>>();
    for (const rz of rateZoneCombos) {
      const k = `${rz.vendor}::${rz.service}`;
      let set = rateZonesByPair.get(k);
      if (!set) {
        set = new Set();
        rateZonesByPair.set(k, set);
      }
      set.add(rz.zone);
    }

    const rateDocsByPair = new Map<string, Set<string>>();
    for (const rd of rateDocCombos) {
      const k = `${rd.vendor}::${rd.service}`;
      let set = rateDocsByPair.get(k);
      if (!set) {
        set = new Set();
        rateDocsByPair.set(k, set);
      }
      if (rd.docType) set.add(rd.docType);
    }

    const rateLists = rateRows
      .map((rg) => {
        const key = `${rg.vendor}::${rg.service}`;
        const fMeta = rateFileMap.get(key);
        return {
          key,
          vendor: rg.vendor,
          service: rg.service,
          count: rg._count._all,
          zones: rateZonesByPair.get(key)?.size ?? 0,
          minWeight: rg._min.weight ?? 0,
          maxWeight: rg._max.weight ?? 0,
          minPrice: rg._min.price ?? 0,
          maxPrice: rg._max.price ?? 0,
          docTypes: Array.from(rateDocsByPair.get(key) ?? []).sort((a, b) => a.localeCompare(b)),
          filename: fMeta?.filename ?? null,
          uploadedAt: fMeta?.uploadedAt ?? null,
        };
      })
      .sort(
        (a, b) =>
          a.vendor.localeCompare(b.vendor, undefined, { sensitivity: "base" }) ||
          a.service.localeCompare(b.service, undefined, { sensitivity: "base" })
      );

    // Include uploaded rate filenames that might have 0 rows? Keep rateLists truthful from real Rate rows + filename counts.
    const totalRateEntries = rateLists.reduce((acc, r) => acc + r.count, 0);
    const listsPerVendor = new Map<string, number>();
    for (const rl of rateLists) {
      listsPerVendor.set(rl.vendor, (listsPerVendor.get(rl.vendor) ?? 0) + 1);
    }

    const vendorCoverage = rateGroupsByVendor
      .map((vg) => ({
        vendor: vg.vendor,
        entries: vg._count._all,
        lists: listsPerVendor.get(vg.vendor) ?? 0,
        sharePct: totalRateEntries > 0 ? round1((vg._count._all / totalRateEntries) * 100) : 0,
      }))
      .sort((a, b) => b.entries - a.entries);

    const docTypeBreakdown = docTypeGroups
      .map((dg) => ({
        key: dg.docType || "Unknown",
        label: dg.docType || "Unknown",
        count: dg._count._all,
      }))
      .sort((a, b) => b.count - a.count);

    const topZoneBuckets = zoneBucketGroups
      .map((zb) => ({
        zone: zb.zone || "Unassigned",
        count: zb._count._all,
      }))
      .sort((a, b) => b.count - a.count || naturalZoneCompare(a.zone, b.zone))
      .slice(0, 12);

    const configuredZoneServices = zoneServices.filter((s) => s.uploaded).length;
    const latestFilename =
      lastRateUploadAt && (!lastZoneUploadAt || lastRateUploadAt >= lastZoneUploadAt)
        ? latestRateFile
        : latestZoneFile;

    return ok({
      success: true,
      stats: {
        totalZoneMappings,
        totalZoneServices: zoneServices.length,
        configuredZoneServices,
        totalServiceModes: serviceModes.length,
        totalCountries,
        totalRateLists: rateLists.length,
        totalRateEntries,
        totalVendorsWithRates: vendorCoverage.length,
        lastZoneUploadAt: lastZoneUploadAt ? lastZoneUploadAt.toISOString() : null,
        lastRateUploadAt: lastRateUploadAt ? lastRateUploadAt.toISOString() : null,
        latestFilename,
      },
      zoneServices,
      rateLists,
      vendorCoverage,
      docTypeBreakdown,
      topZoneBuckets,
    });
  }
);
