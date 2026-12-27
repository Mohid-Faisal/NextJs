import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import Country from "country-state-city/lib/country";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/core/auth";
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
  filename: string | null;
};

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const session = await getSession(req);
    let organizationId: number;

    if (session) {
      organizationId = session.organizationId;
    } else if (searchParams.get("public") === "1") {
      const [globalRow, remoteAreaRow] = await Promise.all([
        prisma.appSetting.findUnique({ where: { key: "public_tools_disabled" } }),
        prisma.appSetting.findUnique({ where: { key: "public_remote_area_enabled" } }),
      ]);
      const disabled = globalRow?.value == null ? true : globalRow.value !== "false";
      const remoteAreaEnabled =
        remoteAreaRow?.value == null ? !disabled : remoteAreaRow.value === "true";

      if (disabled || !remoteAreaEnabled) {
        return NextResponse.json(
          { success: false, message: "Unauthorized" },
          { status: 401 }
        );
      }

      const primaryOrg =
        (await prisma.organization.findUnique({ where: { id: 1 }, select: { id: true } })) ??
        (await prisma.organization.findFirst({ orderBy: { id: "asc" }, select: { id: true } }));

      if (!primaryOrg) {
        return NextResponse.json(
          { success: false, message: "Organization not found" },
          { status: 404 }
        );
      }
      organizationId = primaryOrg.id;
    } else {
      return NextResponse.json(
        { success: false, message: "Unauthorized" },
        { status: 401 }
      );
    }

    const countryParam = (searchParams.get("country") || "").trim();
    const cityParam = (searchParams.get("city") || "").trim();
    const postalParam = (searchParams.get("postalCode") || "").trim();
    const includeCount = searchParams.get("includeCount") !== "0";

    if (!countryParam) {
      return NextResponse.json(
        { success: false, message: "Country is required" },
        { status: 400 }
      );
    }
    if (!cityParam && !postalParam) {
      return NextResponse.json(
        { success: false, message: "Enter a city or postal code to verify" },
        { status: 400 }
      );
    }

    const countryObj = Country.getAllCountries().find(
      (c) =>
        c.isoCode.toLowerCase() === countryParam.toLowerCase() ||
        c.name.toLowerCase() === countryParam.toLowerCase()
    );
    const countryCode = countryObj?.isoCode || countryParam;
    const countryName = countryObj?.name || countryParam;
    const aliases = getCountrySearchAliases(countryCode, countryName);

    const countryWhere = {
      organizationId,
      OR: [
        { country: { in: aliases } },
        { country: { contains: countryName } },
        { iataCode: { in: aliases } },
      ],
    };

    const isPureNumericPostal =
      Boolean(postalParam) && /^\d+(\.\d+)?$/.test(postalParam.trim());

    let candidateRows: CandidateRow[];
    let scannedRows: number;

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

      const rawCandidatesPromise = prisma.$queryRaw<CandidateRow[]>(Prisma.sql`
        SELECT id, company, country, iataCode, low, high, city, filename
        FROM \`RemoteArea\`
        WHERE organizationId = ${organizationId}
          AND (
            country IN (${Prisma.join(aliases)})
            OR country LIKE ${likeName}
            OR iataCode IN (${Prisma.join(aliases)})
          )
          AND ${matchCond}
      `);

      if (includeCount) {
        const [totalForCountry, rawCandidates] = await Promise.all([
          prisma.remoteArea.count({ where: countryWhere }),
          rawCandidatesPromise,
        ]);
        scannedRows = totalForCountry;
        candidateRows = rawCandidates;
      } else {
        candidateRows = await rawCandidatesPromise;
        scannedRows = candidateRows.length;
      }
    } else {
      const rows = await prisma.remoteArea.findMany({
        where: {
          ...countryWhere,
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
          filename: true,
        },
      });
      scannedRows = rows.length;
      candidateRows = rows;
    }

    const matches = candidateRows.filter((area) => {
      const zipHit = postalParam ? isPostalMatch(area, postalParam) : false;
      const cityHit = cityParam ? isCityMatch(area, cityParam) : false;
      return zipHit || cityHit;
    });

    // Core carriers (DHL, FedEx, UPS)
    const carriers = CORE_CARRIERS.map((carrier) => {
      const carrierMatches = matches.filter((m) =>
        (m.company || "").toUpperCase().includes(carrier.key)
      );
      return {
        key: carrier.key,
        name: carrier.name,
        logo: carrier.logo,
        isRemote: carrierMatches.length > 0,
        matchCount: carrierMatches.length,
        sampleMatch: carrierMatches[0] ?? null,
      };
    });

    // Any additional custom carriers uploaded in this org
    const extraMap = new Map<string, { company: string; logo: string | null; count: number; sampleMatch: typeof matches[number] }>();
    for (const m of matches) {
      const upper = (m.company || "").toUpperCase();
      if (CORE_CARRIERS.some((c) => upper.includes(c.key))) continue;
      const existing = extraMap.get(m.company);
      if (existing) {
        existing.count += 1;
      } else {
        extraMap.set(m.company, {
          company: m.company,
          logo: getCarrierLogo(m.company),
          count: 1,
          sampleMatch: m,
        });
      }
    }

    return NextResponse.json({
      success: true,
      query: {
        countryCode,
        countryName,
        city: cityParam,
        postalCode: postalParam,
      },
      scannedRows,
      isRemote: carriers.some((c) => c.isRemote) || extraMap.size > 0,
      matchCount: matches.length,
      carriers,
      extraCarriers: Array.from(extraMap.values()),
      matches: matches.slice(0, 50),
    });
  } catch (error) {
    console.error("Error checking remote area:", error);
    return NextResponse.json(
      {
        success: false,
        message: error instanceof Error ? error.message : "Failed to check remote area",
      },
      { status: 500 }
    );
  }
}
