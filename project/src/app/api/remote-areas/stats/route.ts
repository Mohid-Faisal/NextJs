import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireApiSession } from "@/lib/auth/requireApiSession";
import { getCarrierLogo, round1 } from "@/lib/remoteAreas/remoteAreaUtils";

export async function GET(req: NextRequest) {
  try {
    const auth = await requireApiSession(req);
    if (auth.error) return auth.error;
    const session = auth.session;

    const base = { organizationId: session.organizationId };

    const [
      totalEntries,
      carrierGroups,
      carrierCountryGroups,
      carrierIataGroups,
      countryGroups,
      distinctCountries,
      distinctIata,
      cityRuleCount,
      latestRow,
      singlePostalCount,
    ] = await Promise.all([
      prisma.remoteArea.count({ where: base }),
      prisma.remoteArea.groupBy({
        by: ["company"],
        where: base,
        _count: { id: true },
        _max: { uploadedAt: true },
        orderBy: { _count: { id: "desc" } },
      }),
      prisma.remoteArea.groupBy({
        by: ["company", "country"],
        where: base,
      }),
      prisma.remoteArea.groupBy({
        by: ["company", "iataCode"],
        where: base,
      }),
      prisma.remoteArea.groupBy({
        by: ["country"],
        where: base,
        _count: { id: true },
        orderBy: { _count: { id: "desc" } },
        take: 12,
      }),
      prisma.remoteArea.groupBy({
        by: ["country"],
        where: base,
        orderBy: { country: "asc" },
      }),
      prisma.remoteArea.groupBy({
        by: ["iataCode"],
        where: base,
      }),
      prisma.remoteArea.count({
        where: {
          ...base,
          AND: [
            { city: { not: null } },
            { city: { not: "" } },
          ],
        },
      }),
      prisma.remoteArea.findFirst({
        where: base,
        orderBy: { uploadedAt: "desc" },
        select: { uploadedAt: true, filename: true },
      }),
      prisma.remoteArea.count({
        where: {
          ...base,
          OR: [{ city: null }, { city: "" }],
          AND: [{ low: { not: "" } }, { low: { not: "0" } }],
        },
      }),
    ]);

    // Map per-carrier country/IATA counts & latest filename in parallel
    const countriesByCarrier = new Map<string, number>();
    for (const row of carrierCountryGroups) {
      if (!row.country) continue;
      countriesByCarrier.set(row.company, (countriesByCarrier.get(row.company) ?? 0) + 1);
    }
    const iataByCarrier = new Map<string, number>();
    for (const row of carrierIataGroups) {
      if (!row.iataCode) continue;
      iataByCarrier.set(row.company, (iataByCarrier.get(row.company) ?? 0) + 1);
    }

    const carrierMeta = await Promise.all(
      carrierGroups.map(async (g) => {
        const [latestForCarrier, cityCountForCarrier] = await Promise.all([
          prisma.remoteArea.findFirst({
            where: { ...base, company: g.company },
            orderBy: { uploadedAt: "desc" },
            select: { filename: true, uploadedAt: true },
          }),
          prisma.remoteArea.count({
            where: {
              ...base,
              company: g.company,
              AND: [{ city: { not: null } }, { city: { not: "" } }],
            },
          }),
        ]);
        const count = g._count.id;
        return {
          company: g.company,
          logo: getCarrierLogo(g.company),
          count,
          sharePct: totalEntries > 0 ? round1((count / totalEntries) * 100) : 0,
          countries: countriesByCarrier.get(g.company) ?? 0,
          iataCodes: iataByCarrier.get(g.company) ?? 0,
          cityRules: cityCountForCarrier,
          postalRules: Math.max(0, count - cityCountForCarrier),
          filename: latestForCarrier?.filename || "Manual Entry",
          uploadedAt: latestForCarrier?.uploadedAt
            ? latestForCarrier.uploadedAt.toISOString()
            : g._max.uploadedAt
            ? g._max.uploadedAt.toISOString()
            : null,
        };
      })
    );

    const postalRuleCount = Math.max(0, totalEntries - cityRuleCount);

    const topCountries = countryGroups.map((g) => ({
      country: g.country,
      count: g._count.id,
      sharePct: totalEntries > 0 ? round1((g._count.id / totalEntries) * 100) : 0,
    }));

    const entryTypes = [
      { key: "postal", label: "Postal Ranges", count: postalRuleCount },
      { key: "city", label: "City Rules", count: cityRuleCount },
    ].filter((t) => t.count > 0);

    return NextResponse.json({
      success: true,
      stats: {
        totalEntries,
        totalCarriers: carrierGroups.length,
        totalCountries: distinctCountries.filter((c) => Boolean(c.country)).length,
        totalIataCodes: distinctIata.filter((i) => Boolean(i.iataCode)).length,
        withCities: cityRuleCount,
        withPostal: postalRuleCount,
        singleOrRangePostal: singlePostalCount,
        lastUploadedAt: latestRow?.uploadedAt ? latestRow.uploadedAt.toISOString() : null,
        latestFilename: latestRow?.filename || "—",
      },
      carriers: carrierMeta,
      topCountries,
      entryTypes,
      countriesList: distinctCountries
        .map((c) => c.country)
        .filter((c): c is string => Boolean(c && c.trim())),
    });
  } catch (error) {
    console.error("Error fetching remote area stats:", error);
    return NextResponse.json(
      {
        success: false,
        message: error instanceof Error ? error.message : "Failed to fetch stats",
      },
      { status: 500 }
    );
  }
}
