import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireApiSession } from "@/lib/auth/requireApiSession";
import { getCarrierLogo, round1 } from "@/lib/remoteAreas/remoteAreaUtils";

type SummaryRow = {
  totalEntries: bigint | number;
  withCities: bigint | number;
  singleOrRangePostal: bigint | number;
  totalIataCodes: bigint | number;
};

type CarrierRow = {
  company: string;
  cnt: bigint | number;
  countries: bigint | number;
  iataCodes: bigint | number;
  cityRules: bigint | number;
  maxUploadedAt: Date | null;
};

export async function GET(req: NextRequest) {
  try {
    const auth = await requireApiSession(req);
    if (auth.error) return auth.error;
    const orgId = auth.session.organizationId;

    const [summaryRows, carrierRows, countryGroups, latestRow] = await Promise.all([
      prisma.$queryRaw<SummaryRow[]>`
        SELECT
          COUNT(*) AS totalEntries,
          COALESCE(SUM(CASE WHEN city IS NOT NULL AND city <> '' THEN 1 ELSE 0 END), 0) AS withCities,
          COALESCE(SUM(CASE WHEN (city IS NULL OR city = '') AND low <> '' AND low <> '0' THEN 1 ELSE 0 END), 0) AS singleOrRangePostal,
          COUNT(DISTINCT CASE WHEN iataCode IS NOT NULL AND iataCode <> '' THEN iataCode END) AS totalIataCodes
        FROM RemoteArea
        WHERE organizationId = ${orgId}
      `,
      prisma.$queryRaw<CarrierRow[]>`
        SELECT
          company,
          COUNT(*) AS cnt,
          COUNT(DISTINCT CASE WHEN country IS NOT NULL AND country <> '' THEN country END) AS countries,
          COUNT(DISTINCT CASE WHEN iataCode IS NOT NULL AND iataCode <> '' THEN iataCode END) AS iataCodes,
          COALESCE(SUM(CASE WHEN city IS NOT NULL AND city <> '' THEN 1 ELSE 0 END), 0) AS cityRules,
          MAX(uploadedAt) AS maxUploadedAt
        FROM RemoteArea
        WHERE organizationId = ${orgId}
        GROUP BY company
        ORDER BY cnt DESC
      `,
      prisma.remoteArea.groupBy({
        by: ["country"],
        where: { organizationId: orgId },
        _count: { id: true },
        orderBy: { country: "asc" },
      }),
      prisma.remoteArea.findFirst({
        where: { organizationId: orgId },
        orderBy: { uploadedAt: "desc" },
        select: { uploadedAt: true, filename: true },
      }),
    ]);

    const summary = summaryRows[0];
    const totalEntries = Number(summary?.totalEntries ?? 0);
    const cityRuleCount = Number(summary?.withCities ?? 0);
    const singlePostalCount = Number(summary?.singleOrRangePostal ?? 0);
    const totalIataCodes = Number(summary?.totalIataCodes ?? 0);
    const postalRuleCount = Math.max(0, totalEntries - cityRuleCount);

    // 1-row index seek per carrier using @@index([organizationId, company, uploadedAt])
    const carrierLatest = await Promise.all(
      carrierRows.map((g) =>
        prisma.remoteArea.findFirst({
          where: { organizationId: orgId, company: g.company },
          orderBy: { uploadedAt: "desc" },
          select: { filename: true, uploadedAt: true },
        })
      )
    );

    const carrierMeta = carrierRows.map((g, idx) => {
      const latestForCarrier = carrierLatest[idx];
      const count = Number(g.cnt ?? 0);
      const cityRules = Number(g.cityRules ?? 0);
      return {
        company: g.company,
        logo: getCarrierLogo(g.company),
        count,
        sharePct: totalEntries > 0 ? round1((count / totalEntries) * 100) : 0,
        countries: Number(g.countries ?? 0),
        iataCodes: Number(g.iataCodes ?? 0),
        cityRules,
        postalRules: Math.max(0, count - cityRules),
        filename: latestForCarrier?.filename || "Manual Entry",
        uploadedAt: latestForCarrier?.uploadedAt
          ? latestForCarrier.uploadedAt.toISOString()
          : g.maxUploadedAt
          ? new Date(g.maxUploadedAt).toISOString()
          : null,
      };
    });

    const topCountries = [...countryGroups]
      .sort((a, b) => b._count.id - a._count.id)
      .slice(0, 12)
      .map((g) => ({
        country: g.country,
        count: g._count.id,
        sharePct: totalEntries > 0 ? round1((g._count.id / totalEntries) * 100) : 0,
      }));

    const countriesList = countryGroups
      .map((c) => c.country)
      .filter((c): c is string => Boolean(c && c.trim()));

    const entryTypes = [
      { key: "postal", label: "Postal Ranges", count: postalRuleCount },
      { key: "city", label: "City Rules", count: cityRuleCount },
    ].filter((t) => t.count > 0);

    return NextResponse.json({
      success: true,
      stats: {
        totalEntries,
        totalCarriers: carrierRows.length,
        totalCountries: countryGroups.filter((c) => Boolean(c.country)).length,
        totalIataCodes,
        withCities: cityRuleCount,
        withPostal: postalRuleCount,
        singleOrRangePostal: singlePostalCount,
        lastUploadedAt: latestRow?.uploadedAt ? latestRow.uploadedAt.toISOString() : null,
        latestFilename: latestRow?.filename || "—",
      },
      carriers: carrierMeta,
      topCountries,
      entryTypes,
      countriesList,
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
