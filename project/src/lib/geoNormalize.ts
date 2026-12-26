import Country from "country-state-city/lib/country";
import type StateModule from "country-state-city/lib/state";

let stateModCache: typeof StateModule | null = null;
let stateModPromise: Promise<typeof StateModule> | null = null;

async function loadStateModule(): Promise<typeof StateModule> {
  if (stateModCache) return stateModCache;
  if (!stateModPromise) {
    stateModPromise = import("country-state-city/lib/state").then((m) => {
      stateModCache = m.default;
      return m.default;
    });
  }
  return stateModPromise;
}

const COUNTRY_ALIASES: Record<string, string> = {
  usa: "US",
  uae: "AE",
  uk: "GB",
  "united states of america": "US",
  "united states": "US",
  "united arab emirates": "AE",
  "united kingdom": "GB",
};

/** Map a stored country name or ISO code to a Select-compatible ISO code. */
export function resolveCountryIso(country?: string | null): string {
  if (!country) return "";
  const trimmed = country.trim();
  if (!trimmed) return "";
  if (trimmed.length === 2) {
    const byCode = Country.getCountryByCode(trimmed.toUpperCase());
    return byCode?.isoCode || trimmed.toUpperCase();
  }
  const alias = COUNTRY_ALIASES[trimmed.toLowerCase()];
  if (alias) return alias;
  const match = Country.getAllCountries().find(
    (c) => c.name.toLowerCase() === trimmed.toLowerCase()
  );
  return match?.isoCode || "";
}

function matchStateIso(
  stateMod: typeof StateModule,
  trimmed: string,
  countryIso: string
): string {
  const states = stateMod.getStatesOfCountry(countryIso);
  if (states.some((s) => s.isoCode === trimmed)) return trimmed;
  const byName = states.find(
    (s) => s.name.toLowerCase() === trimmed.toLowerCase()
  );
  return byName?.isoCode || "";
}

/** Map a stored state name or ISO code to a Select-compatible ISO code (uses cached state dataset). */
export function resolveStateIso(
  state?: string | null,
  countryIso?: string | null
): string {
  if (!state || !countryIso || !stateModCache) return "";
  const trimmed = state.trim();
  if (!trimmed) return "";
  return matchStateIso(stateModCache, trimmed, countryIso);
}

/** Async variant that dynamically loads the state dataset when not yet cached. */
export async function resolveStateIsoAsync(
  state?: string | null,
  countryIso?: string | null
): Promise<string> {
  if (!state || !countryIso) return "";
  const trimmed = state.trim();
  if (!trimmed) return "";
  const stateMod = await loadStateModule();
  return matchStateIso(stateMod, trimmed, countryIso);
}
