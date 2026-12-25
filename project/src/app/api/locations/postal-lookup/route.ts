import { City, State } from "country-state-city";
import { createHandler, ok } from "@/lib/api/handler";
import { findCuratedByPostal, searchCuratedByCity, type CityPostalEntry } from "@/lib/postalCodes";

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

async function queryNominatim(param: "postalcode" | "city", value: string, iso: string, limit: number) {
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/search?${param}=${encodeURIComponent(value)}&countrycodes=${encodeURIComponent(iso.toLowerCase())}&format=json&addressdetails=1&limit=${limit}`,
      { headers: { "User-Agent": "PSS-Courier-Platform/1.0" }, next: { revalidate: 86400 } }
    );
    const data = res.ok ? await res.json() : [];
    return Array.isArray(data) ? (data as Array<{ address?: Record<string, string> }>) : [];
  } catch { return []; }
}

export const GET = createHandler({ auth: "none" }, async ({ searchParams }) => {
  const iso = (searchParams.get("country") || "").toUpperCase().trim();
  const cityQuery = (searchParams.get("city") || "").trim();
  const postalQuery = (searchParams.get("postalCode") || "").trim();
  if (!iso) return ok({ results: [] });

  try {
    if (postalQuery) {
      const curated = findCuratedByPostal(iso, postalQuery);
      if (curated.length > 0 && curated[0].postalCode.toLowerCase() === postalQuery.toLowerCase()) return ok({ results: curated });
      const live: CityPostalEntry[] = [...curated];

      try {
        const zRes = await fetch(`https://api.zippopotam.us/${encodeURIComponent(iso.toLowerCase())}/${encodeURIComponent(postalQuery)}`, { next: { revalidate: 86400 } });
        if (zRes.ok) {
          const zData = await zRes.json();
          for (const p of Array.isArray(zData?.places) ? zData.places : []) {
            const placeName = String(p["place name"] || "").trim();
            if (placeName) live.push({ city: placeName, postalCode: String(zData["post code"] || postalQuery), state: String(p.state || p["state abbreviation"] || "").trim() || undefined });
          }
        }
      } catch { /* fallback to Nominatim */ }

      if (live.length === 0 && postalQuery.length >= 3) {
        for (const item of await queryNominatim("postalcode", postalQuery, iso, 5)) {
          const a = item.address || {};
          const city = a.city || a.town || a.village || a.county || a.state_district || "";
          if (city) live.push({ city: String(city), postalCode: String(a.postcode || postalQuery), state: String(a.state || a.province || a.region || "").trim() || undefined });
        }
      }
      return ok({ results: dedupeEntries(live).slice(0, 10) });
    }

    const results: CityPostalEntry[] = [...searchCuratedByCity(iso, cityQuery)];
    if (cityQuery.length >= 2) {
      for (const item of await queryNominatim("city", cityQuery, iso, 10)) {
        const a = item.address || {};
        const city = a.city || a.town || a.village || a.municipality || cityQuery;
        const postcode = a.postcode ? String(a.postcode).split(";")[0].trim() : "";
        if (city && postcode) results.push({ city: String(city), postalCode: postcode, state: String(a.state || a.province || a.region || "").trim() || undefined });
      }
    }
    if (results.length < 8) {
      const all = City.getCitiesOfCountry(iso) ?? [];
      const q = cityQuery.toLowerCase();
      for (const c of (q ? all.filter((x) => x.name.toLowerCase().includes(q)) : all).slice(0, 12)) {
        if (!results.some((r) => r.city.toLowerCase() === c.name.toLowerCase())) {
          results.push({ city: c.name, postalCode: "", state: c.stateCode ? State.getStateByCodeAndCountry(c.stateCode, iso)?.name : undefined });
        }
      }
    }
    return ok({ results: dedupeEntries(results).slice(0, 15) });
  } catch (error) {
    console.error("Postal lookup error:", error);
    return ok({ results: [] });
  }
});
