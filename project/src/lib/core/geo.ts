import { Country, State } from "country-state-city";

export function resolveCountryName(codeOrName: string | null | undefined): string {
  if (!codeOrName) return "";
  const trimmed = codeOrName.trim();
  if (!trimmed) return "";
  if (trimmed.length === 2) {
    const country = Country.getCountryByCode(trimmed.toUpperCase());
    if (country) return country.name;
  }
  return trimmed;
}

export function resolveStateName(
  stateCode: string | null | undefined,
  countryCode?: string | null
): string {
  if (!stateCode) return "";
  const trimmed = stateCode.trim();
  if (!countryCode) return trimmed;
  const state = State.getStateByCodeAndCountry(
    trimmed.toUpperCase(),
    countryCode.trim().toUpperCase()
  );
  return state ? state.name : trimmed;
}
