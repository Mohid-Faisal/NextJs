import { Prisma } from "@prisma/client";
import Country from "country-state-city/lib/country";
import { prisma } from "@/lib/prisma";
import { createHandler, ok } from "@/lib/api/handler";
import { getPublicToolsFlags, resolvePublicCatalogOrgId } from "@/lib/publicToolsConfig";
import {
  getCarrierLogo,
  getCountrySearchAliases,
  isCityMatch,
  isPostalMatch,
  normalizePostal,
} from "@/lib/remoteAreas/remoteAreaUtils";

const CORE_CARRIERS = [
  { key: "DHL", name: "DHL Express", logo: "/logo/DHL.png" },
  { key: "FEDEX", name: "FedEx", logo: "/logo/FedEx.png" },
  { key: "UPS", name: "UPS", logo: "/logo/UPS.png" },
];

type CandidateRow = {
  id: number;
  company: string;
  country: string;
  iataCode: string;
  low: string;
  high: string;
  city: string | null;
};

export const GET = createHandler(
  {
    auth: "none",
    rateLimit: { requests: 30, windowMs: 60_000 },
    errorMessage: "Failed to check remote area status",
  },
  async ({ searchParams }) => {
    const flags = await getPublicToolsFlags();
    if (!flags.remoteAreaEnabled) {
      return ok({ success: false, error: "Remote Area Lookup is currently disabled." }, 403);
    }

    const countryParam = (searchParams.get("country") || "").trim();
    const cityParam = (searchParams.get("city") || "").trim();
    const postalParam = (searchParams.get("postalCode") || "").trim();

    if (!countryParam) {
      return ok({ success: false, error: "Country is required." }, 400);
    }
    if (!cityParam && !postalParam) {
      return ok({ success: false, error: "Enter a city or postal code to verify." }, 400);
    }

    const orgId = await resolvePublicCatalogOrgId("remoteArea");
    if (!orgId) {
      return ok({
        success: true,
        isRemote: false,
        carriers: CORE_CARRIERS.map((c) => ({ ...c, isRemote: false, area: null })),
        extraMatches: [],
      });
    }

    const countryObj = Country.getAllCountries().find(
      (c) =>
        c.isoCode.toLowerCase() === countryParam.toLowerCase() ||
        c.name.toLowerCase() === countryParam.toLowerCase()
    );
    const countryCode = countryObj?.isoCode || countryParam;
    const countryName = countryObj?.name || countryParam;
    const aliases = getCountrySearchAliases(countryCode, countryName);

    const isPureNumericPostal =
      Boolean(postalParam) && /^\d+(\.\d+)?$/.test(postalParam.trim());

    let candidateRows: CandidateRow[];
    if (isPureNumericPostal) {
      const qTrim = normalizePostal(postalParam);
      const qCompact = qTrim.replace(/\s+/g, "");
      const qNum = Number(qTrim);
      const likeName = `%${countryName}%`;
      const postalCond =
        qCompact.length >= 3
          ? Prisma.sql`(REPLACE(UPPER(\`low\`), ' ', '') LIKE ${`%${qCompact}%`} OR REPLACE(UPPER(\`high\`), ' ', '') LIKE ${`%${qCompact}%`})`
          : Prisma.sql`(REPLACE(UPPER(TRIM(\`low\`)), ' ', '') = ${qCompact} OR REPLACE(UPPER(TRIM(\`high\`)), ' ', '') = ${qCompact})`;

      const matchCond = cityParam
        ? Prisma.sql`(
            ${postalCond}
            OR (
              \`low\` REGEXP '^[0-9]+(\\.[0-9]+)?$'
              AND \`high\` REGEXP '^[0-9]+(\\.[0-9]+)?$'
              AND LEAST(CAST(\`low\` AS DECIMAL(20,4)), CAST(\`high\` AS DECIMAL(20,4))) <= ${qNum}
              AND GREATEST(CAST(\`low\` AS DECIMAL(20,4)), CAST(\`high\` AS DECIMAL(20,4))) >= ${qNum}
            )
            OR LOWER(\`city\`) LIKE ${`%${cityParam.toLowerCase()}%`}
          )`
        : Prisma.sql`(
            ${postalCond}
            OR (
              \`low\` REGEXP '^[0-9]+(\\.[0-9]+)?$'
              AND \`high\` REGEXP '^[0-9]+(\\.[0-9]+)?$'
              AND LEAST(CAST(\`low\` AS DECIMAL(20,4)), CAST(\`high\` AS DECIMAL(20,4))) <= ${qNum}
              AND GREATEST(CAST(\`low\` AS DECIMAL(20,4)), CAST(\`high\` AS DECIMAL(20,4))) >= ${qNum}
            )
          )`;

      candidateRows = await prisma.$queryRaw<CandidateRow[]>(Prisma.sql`
        SELECT id, company, country, iataCode, low, high, city
        FROM \`RemoteArea\`
        WHERE organizationId = ${orgId}
          AND (
            country IN (${Prisma.join(aliases)})
            OR country LIKE ${likeName}
            OR iataCode IN (${Prisma.join(aliases)})
          )
          AND ${matchCond}
      `);
    } else {
      candidateRows = await prisma.remoteArea.findMany({
        where: {
          organizationId: orgId,
          OR: [
            { country: { in: aliases } },
            { country: { contains: countryName } },
            { iataCode: { in: aliases } },
          ],
          ...(!cityParam ? { NOT: { AND: [{ low: "0" }, { high: "0" }] } } : {}),
        },
        select: {
          id: true,
          company: true,
          country: true,
          iataCode: true,
          low: true,
          high: true,
          city: true,
        },
      });
    }

    const matches = candidateRows.filter((area) => {
      const zipHit = postalParam ? isPostalMatch(area, postalParam) : false;
      const cityHit = cityParam ? isCityMatch(area, cityParam) : false;
      return zipHit || cityHit;
    });

    const carriers = CORE_CARRIERS.map((carrier) => {
      const carrierMatches = matches.filter((m) =>
        (m.company || "").toUpperCase().includes(carrier.key)
      );
      const sample = carrierMatches[0];
      return {
        key: carrier.key,
        name: carrier.name,
        logo: carrier.logo,
        isRemote: carrierMatches.length > 0,
        area: sample
          ? {
              company: sample.company,
              low: sample.low,
              high: sample.high,
              city: sample.city,
              country: sample.country,
            }
          : null,
      };
    });

    const extraMap = new Map<
      string,
      { company: string; logo: string | null; area: { low: string; high: string; city: string | null } }
    >();
    for (const m of matches) {
      const upper = (m.company || "").toUpperCase();
      if (CORE_CARRIERS.some((c) => upper.includes(c.key))) continue;
      if (!extraMap.has(m.company)) {
        extraMap.set(m.company, {
          company: m.company,
          logo: getCarrierLogo(m.company),
          area: { low: m.low, high: m.high, city: m.city },
        });
      }
    }

    const extraMatches = Array.from(extraMap.values());
    const isRemote = carriers.some((c) => c.isRemote) || extraMatches.length > 0;

    return ok({
      success: true,
      isRemote,
      carriers,
      extraMatches,
    });
  }
);
