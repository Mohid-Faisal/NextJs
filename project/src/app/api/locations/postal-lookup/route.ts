import { NextRequest, NextResponse } from "next/server";
import { City, State } from "country-state-city";
import {
  findCuratedByPostal,
  searchCuratedByCity,
  type CityPostalEntry,
} from "@/lib/postalCodes";

function dedupeEntries(entries: CityPostalEntry[]): CityPostalEntry[] {
  const seen = new Set<string>();
  const out: CityPostalEntry[] = [];
  for (const e of entries) {
    const city = (e.city || "").trim();
    const postalCode = (e.postalCode || "").trim();
    const state = (e.state || "").trim() || undefined;
    if (!city) continue;
    const key = `${city.toLowerCase()}|${postalCode.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ city, postalCode, ...(state ? { state } : {}) });
  }
  return out;
}

/**
 * GET /api/locations/postal-lookup?country=PK&city=Lahore
 * GET /api/locations/postal-lookup?country=US&postalCode=70065
 *
 * Returns matching `{ city, postalCode }` suggestions for city dropdowns
 * and postal-code-to-city reverse lookup.
 */
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const iso = (sp.get("country") || "").toUpperCase().trim();
  const cityQuery = (sp.get("city") || "").trim();
  const postalQuery = (sp.get("postalCode") || "").trim();

  if (!iso) {
    return NextResponse.json({ results: [] });
  }

  try {
    // 1. Reverse lookup: Postal Code -> City
    if (postalQuery) {
      const curated = findCuratedByPostal(iso, postalQuery);
      if (curated.length > 0 && curated[0].postalCode.toLowerCase() === postalQuery.toLowerCase()) {
        return NextResponse.json({ results: curated });
      }

      const liveResults: CityPostalEntry[] = [...curated];

      // Try Zippopotam.us (fast, free, supports 60+ countries)
      try {
        const zRes = await fetch(
          `https://api.zippopotam.us/${encodeURIComponent(iso.toLowerCase())}/${encodeURIComponent(postalQuery)}`,
          { next: { revalidate: 86400 } }
        );
        if (zRes.ok) {
          const zData = await zRes.json();
          const places = Array.isArray(zData?.places) ? zData.places : [];
          for (const p of places) {
            const placeName = String(p["place name"] || "").trim();
            if (placeName) {
              liveResults.push({
                city: placeName,
                postalCode: String(zData["post code"] || postalQuery),
                state: String(p.state || p["state abbreviation"] || "").trim() || undefined,
              });
            }
          }
        }
      } catch {
        // Ignore and fallback to Nominatim
      }

      // Fallback to Nominatim if Zippopotam returned nothing
      if (liveResults.length === 0 && postalQuery.length >= 3) {
        try {
          const nUrl = `https://nominatim.openstreetmap.org/search?postalcode=${encodeURIComponent(
            postalQuery
          )}&countrycodes=${encodeURIComponent(
            iso.toLowerCase()
          )}&format=json&addressdetails=1&limit=5`;
          const nRes = await fetch(nUrl, {
            headers: { "User-Agent": "PSS-Courier-Platform/1.0" },
            next: { revalidate: 86400 },
          });
          if (nRes.ok) {
            const nData = await nRes.json();
            if (Array.isArray(nData)) {
              for (const item of nData) {
                const addr = item?.address || {};
                const resolvedCity =
                  addr.city ||
                  addr.town ||
                  addr.village ||
                  addr.county ||
                  addr.state_district ||
                  "";
                if (resolvedCity) {
                  liveResults.push({
                    city: String(resolvedCity),
                    postalCode: String(addr.postcode || postalQuery),
                    state: String(addr.state || addr.province || addr.region || "").trim() || undefined,
                  });
                }
              }
            }
          }
        } catch {
          // Non-fatal
        }
      }

      return NextResponse.json({ results: dedupeEntries(liveResults).slice(0, 10) });
    }

    // 2. Forward lookup: City -> City + Postal Code options
    const curated = searchCuratedByCity(iso, cityQuery);
    const results: CityPostalEntry[] = [...curated];

    if (cityQuery.length >= 2) {
      // Query Nominatim for postal codes in this city + country
      try {
        const nUrl = `https://nominatim.openstreetmap.org/search?city=${encodeURIComponent(
          cityQuery
        )}&countrycodes=${encodeURIComponent(
          iso.toLowerCase()
        )}&format=json&addressdetails=1&limit=10`;
        const nRes = await fetch(nUrl, {
          headers: { "User-Agent": "PSS-Courier-Platform/1.0" },
          next: { revalidate: 86400 },
        });
        if (nRes.ok) {
          const nData = await nRes.json();
          if (Array.isArray(nData)) {
            for (const item of nData) {
              const addr = item?.address || {};
              const resolvedCity =
                addr.city ||
                addr.town ||
                addr.village ||
                addr.municipality ||
                cityQuery;
              const postcode = addr.postcode ? String(addr.postcode).split(";")[0].trim() : "";
              if (resolvedCity && postcode) {
                results.push({
                  city: String(resolvedCity),
                  postalCode: postcode,
                  state: String(addr.state || addr.province || addr.region || "").trim() || undefined,
                });
              }
            }
          }
        }
      } catch {
        // Non-fatal
      }
    }

    // Also include matching cities from country-state-city if we still have few results
    if (results.length < 8) {
      const allCities = City.getCitiesOfCountry(iso) ?? [];
      const q = cityQuery.toLowerCase();
      const matchedCities = q
        ? allCities.filter((c) => c.name.toLowerCase().includes(q))
        : allCities;
      for (const c of matchedCities.slice(0, 12)) {
        if (!results.some((r) => r.city.toLowerCase() === c.name.toLowerCase())) {
          const stateObj = c.stateCode
            ? State.getStateByCodeAndCountry(c.stateCode, iso)
            : undefined;
          results.push({ city: c.name, postalCode: "", state: stateObj?.name });
        }
      }
    }

    return NextResponse.json({ results: dedupeEntries(results).slice(0, 15) });
  } catch (error) {
    console.error("Postal lookup error:", error);
    return NextResponse.json({ results: [] });
  }
}
