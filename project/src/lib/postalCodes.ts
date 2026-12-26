import Country from "country-state-city/lib/country";
import type StateModule from "country-state-city/lib/state";

let cachedStateModule: typeof StateModule | null = null;
let stateModulePromise: Promise<typeof StateModule> | null = null;

export function getCachedStateModule(): typeof StateModule | null {
  return cachedStateModule;
}

export async function loadStateModule(): Promise<typeof StateModule> {
  if (cachedStateModule) return cachedStateModule;
  if (!stateModulePromise) {
    stateModulePromise = import("country-state-city/lib/state").then((m) => {
      cachedStateModule = m.default;
      return m.default;
    });
  }
  return stateModulePromise;
}

export type CityPostalEntry = {
  city: string;
  postalCode: string;
  state?: string;
};

/**
 * Curated city + postal code entries for Pakistan (multiple postal zones for major cities)
 * and major international hubs for instant zero-latency suggestions.
 */
export const CURATED_POSTAL_DATA: Record<string, CityPostalEntry[]> = {
  PK: [
    { city: "Lahore", postalCode: "54000", state: "Punjab" },
    { city: "Lahore", postalCode: "53400", state: "Punjab" },
    { city: "Lahore", postalCode: "53500", state: "Punjab" },
    { city: "Lahore", postalCode: "53700", state: "Punjab" },
    { city: "Lahore", postalCode: "53710", state: "Punjab" },
    { city: "Lahore", postalCode: "53720", state: "Punjab" },
    { city: "Lahore", postalCode: "54600", state: "Punjab" },
    { city: "Lahore", postalCode: "54700", state: "Punjab" },
    { city: "Lahore", postalCode: "54810", state: "Punjab" },
    { city: "Karachi", postalCode: "74000", state: "Sindh" },
    { city: "Karachi", postalCode: "74200", state: "Sindh" },
    { city: "Karachi", postalCode: "74400", state: "Sindh" },
    { city: "Karachi", postalCode: "74600", state: "Sindh" },
    { city: "Karachi", postalCode: "75300", state: "Sindh" },
    { city: "Karachi", postalCode: "75500", state: "Sindh" },
    { city: "Karachi", postalCode: "75600", state: "Sindh" },
    { city: "Islamabad", postalCode: "44000", state: "Islamabad Capital Territory" },
    { city: "Islamabad", postalCode: "44010", state: "Islamabad Capital Territory" },
    { city: "Islamabad", postalCode: "44040", state: "Islamabad Capital Territory" },
    { city: "Islamabad", postalCode: "45710", state: "Islamabad Capital Territory" },
    { city: "Rawalpindi", postalCode: "46000", state: "Punjab" },
    { city: "Rawalpindi", postalCode: "46200", state: "Punjab" },
    { city: "Rawalpindi", postalCode: "46300", state: "Punjab" },
    { city: "Faisalabad", postalCode: "38000", state: "Punjab" },
    { city: "Faisalabad", postalCode: "38040", state: "Punjab" },
    { city: "Multan", postalCode: "60000", state: "Punjab" },
    { city: "Multan", postalCode: "60650", state: "Punjab" },
    { city: "Sialkot", postalCode: "51310", state: "Punjab" },
    { city: "Sialkot", postalCode: "51340", state: "Punjab" },
    { city: "Gujranwala", postalCode: "52250", state: "Punjab" },
    { city: "Gujrat", postalCode: "50700", state: "Punjab" },
    { city: "Peshawar", postalCode: "25000", state: "Khyber Pakhtunkhwa" },
    { city: "Quetta", postalCode: "87300", state: "Balochistan" },
    { city: "Hyderabad", postalCode: "71000", state: "Sindh" },
    { city: "Abbottabad", postalCode: "22010", state: "Khyber Pakhtunkhwa" },
    { city: "Bahawalpur", postalCode: "63100", state: "Punjab" },
    { city: "Sargodha", postalCode: "40100", state: "Punjab" },
    { city: "Sukkur", postalCode: "65200", state: "Sindh" },
    { city: "Sahiwal", postalCode: "57000", state: "Punjab" },
    { city: "Jhelum", postalCode: "49600", state: "Punjab" },
    { city: "Mardan", postalCode: "23200", state: "Khyber Pakhtunkhwa" },
    { city: "Kasur", postalCode: "55050", state: "Punjab" },
    { city: "Sheikhupura", postalCode: "39350", state: "Punjab" },
    { city: "Rahim Yar Khan", postalCode: "64200", state: "Punjab" },
    { city: "Larkana", postalCode: "77150", state: "Sindh" },
    { city: "Mirpur", postalCode: "10250", state: "Azad Kashmir" },
    { city: "Muzaffarabad", postalCode: "13100", state: "Azad Kashmir" },
    { city: "Gwadar", postalCode: "91200", state: "Balochistan" },
  ],
  AE: [
    { city: "Dubai", postalCode: "00000", state: "Dubai" },
    { city: "Abu Dhabi", postalCode: "00000", state: "Abu Dhabi" },
    { city: "Sharjah", postalCode: "00000", state: "Sharjah" },
    { city: "Ajman", postalCode: "00000", state: "Ajman" },
  ],
  SA: [
    { city: "Riyadh", postalCode: "11564", state: "Riyadh" },
    { city: "Jeddah", postalCode: "21442", state: "Makkah" },
    { city: "Dammam", postalCode: "31441", state: "Eastern Province" },
    { city: "Mecca", postalCode: "21955", state: "Makkah" },
    { city: "Medina", postalCode: "41311", state: "Al Madinah" },
  ],
};

export function searchCuratedByCity(isoCode: string, cityQuery: string): CityPostalEntry[] {
  const list = CURATED_POSTAL_DATA[isoCode.toUpperCase()] ?? [];
  const q = cityQuery.trim().toLowerCase();
  if (!q) return list.slice(0, 12);
  return list.filter((item) => item.city.toLowerCase().includes(q)).slice(0, 15);
}

export function findCuratedByPostal(isoCode: string, postalQuery: string): CityPostalEntry[] {
  const list = CURATED_POSTAL_DATA[isoCode.toUpperCase()] ?? [];
  const q = postalQuery.trim().toLowerCase();
  if (!q) return [];
  return list.filter((item) => item.postalCode.toLowerCase().startsWith(q)).slice(0, 10);
}

/**
 * Resolve a country name or ISO code to its 2-letter ISO code.
 */
export function resolveIsoFromCountryInput(countryInput: string): string {
  const trimmed = (countryInput || "").trim();
  if (!trimmed) return "";
  if (trimmed.length === 2) return trimmed.toUpperCase();
  const match = Country.getAllCountries().find(
    (c) => c.name.toLowerCase() === trimmed.toLowerCase()
  );
  return match?.isoCode || "";
}

/**
 * Match a state/province name or abbreviation to the exact `isoCode` in `country-state-city`.
 * Uses the dynamically loaded state dataset if available in memory.
 */
export function resolveStateCode(
  countryInput: string,
  stateNameOrCode?: string,
  stateMod: typeof StateModule | null = cachedStateModule
): string {
  const iso = resolveIsoFromCountryInput(countryInput);
  const q = (stateNameOrCode || "").trim().toLowerCase();
  if (!iso || !q || !stateMod) return "";
  const states = stateMod.getStatesOfCountry(iso);
  const exact = states.find(
    (s) => s.isoCode.toLowerCase() === q || s.name.toLowerCase() === q
  );
  if (exact) return exact.isoCode;
  const partial = states.find(
    (s) => s.name.toLowerCase().includes(q) || q.includes(s.name.toLowerCase())
  );
  return partial?.isoCode || "";
}

/**
 * Lookup city + stateCode by postal code for a country (curated first, then live API).
 */
export async function lookupLocationByPostal(
  countryInput: string,
  postalCode: string
): Promise<{ city: string; stateCode: string; stateName?: string } | null> {
  const iso = resolveIsoFromCountryInput(countryInput);
  const trimmed = postalCode.trim();
  if (!iso || trimmed.length < 3) return null;

  const curated = findCuratedByPostal(iso, trimmed);
  const exact = curated.find(
    (c) => c.postalCode.toLowerCase() === trimmed.toLowerCase()
  );
  if (exact) {
    const stateMod = exact.state ? await loadStateModule() : null;
    return {
      city: exact.city,
      stateName: exact.state,
      stateCode: resolveStateCode(iso, exact.state, stateMod),
    };
  }

  try {
    const res = await fetch(
      `/api/locations/postal-lookup?country=${encodeURIComponent(iso)}&postalCode=${encodeURIComponent(trimmed)}`
    );
    if (!res.ok) return null;
    const data = await res.json();
    const first: CityPostalEntry | undefined = data?.results?.[0];
    if (!first?.city) return null;
    const stateMod = first.state ? await loadStateModule() : null;
    return {
      city: first.city,
      stateName: first.state,
      stateCode: resolveStateCode(iso, first.state, stateMod),
    };
  } catch {
    return null;
  }
}
