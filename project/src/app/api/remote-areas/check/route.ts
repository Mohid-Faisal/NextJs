import { NextRequest, NextResponse } from "next/server";
import { Country } from "country-state-city";
import { prisma } from "@/lib/prisma";
import { requireApiSession } from "@/lib/auth/requireApiSession";
import { orgWhere } from "@/lib/tenant/prismaScope";
import {
  getCarrierLogo,
  isCityMatch,
  isPostalMatch,
} from "@/lib/remoteAreas/remoteAreaUtils";

const CORE_CARRIERS = [
  { key: "DHL", name: "DHL Express", logo: "/logo/DHL.png" },
  { key: "FEDEX", name: "FedEx", logo: "/logo/FedEx.png" },
  { key: "UPS", name: "UPS", logo: "/logo/UPS.png" },
];

export async function GET(req: NextRequest) {
  try {
    const auth = await requireApiSession(req);
    if (auth.error) return auth.error;
    const session = auth.session;

    const { searchParams } = new URL(req.url);
    const countryParam = (searchParams.get("country") || "").trim();
    const cityParam = (searchParams.get("city") || "").trim();
    const postalParam = (searchParams.get("postalCode") || "").trim();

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

    // Fetch ONLY rows for this country/IATA (never loads the entire multi-country catalog!)
    const candidateRows = await prisma.remoteArea.findMany({
      where: orgWhere(session, {
        OR: [
          { country: { equals: countryCode } },
          { country: { equals: countryName } },
          { country: { contains: countryName } },
          { iataCode: { equals: countryCode } },
          { iataCode: { equals: countryName } },
        ],
      }),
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
      take: 25000,
    });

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
      scannedRows: candidateRows.length,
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
