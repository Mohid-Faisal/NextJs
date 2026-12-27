import Country from "country-state-city/lib/country";

export interface CountryAutofillEntry {
  code: string;
  name: string;
  phoneCode: string;
  allPhoneCodes: string[];
  aliases: string[];
}

export type CountryAutofillField = "code" | "country" | "phoneCode";

const COUNTRY_SEARCH_ALIASES: Record<string, string[]> = {
  US: ["usa", "u.s.", "u.s.a", "united states of america", "america"],
  GB: ["uk", "u.k.", "great britain", "england", "britain"],
  AE: ["uae", "u.a.e.", "dubai", "abu dhabi", "emirates"],
  SA: ["ksa", "kingdom of saudi arabia"],
  CN: ["prc", "peoples republic of china"],
  KR: ["south korea", "republic of korea"],
  KP: ["north korea", "dprk"],
  RU: ["russia", "russian federation"],
  IR: ["iran"],
  TR: ["turkey", "turkiye"],
  NL: ["holland"],
  CZ: ["czechia", "czech republic"],
  CI: ["ivory coast", "cote divoire"],
  CD: ["drc", "dr congo", "congo-kinshasa"],
  CG: ["congo-brazzaville"],
  VA: ["vatican", "holy see"],
  VN: ["vietnam", "viet nam"],
  HK: ["hong kong"],
  MO: ["macau", "macao"],
  TW: ["taiwan"],
  PS: ["palestine"],
  SY: ["syria"],
  LA: ["laos"],
  BN: ["brunei"],
  BO: ["bolivia"],
  VE: ["venezuela"],
  TZ: ["tanzania"],
  MD: ["moldova"],
  MK: ["macedonia", "north macedonia"],
  SZ: ["swaziland", "eswatini"],
  MM: ["burma", "myanmar"],
  CV: ["cape verde"],
  BS: ["bahamas"],
  GM: ["gambia"],
  FM: ["micronesia"],
};

const POPULAR_SHARED_PHONE_ORDER = new Set(["US", "CA", "GB", "AU", "RU", "KZ", "NO", "MA"]);

export function extractAllPhoneCodes(raw: string | null | undefined): string[] {
  const input = String(raw ?? "").trim();
  if (!input) return [];
  const parts = input
    .split(/\s+and\s+|\s*[,/]\s*/i)
    .map((p) => p.trim().replace(/^\++/, "").trim())
    .filter(Boolean);
  const seen = new Set<string>();
  const result: string[] = [];
  for (const part of parts) {
    const normalized = `+${part}`;
    if (!seen.has(normalized)) {
      seen.add(normalized);
      result.push(normalized);
    }
  }
  return result;
}

export function normalizePhoneCode(raw: string | null | undefined): string {
  return extractAllPhoneCodes(raw)[0] ?? "";
}

function phoneComparable(raw: string | null | undefined): string {
  return String(raw ?? "")
    .trim()
    .replace(/^\++/, "")
    .replace(/[\s-]/g, "")
    .toLowerCase();
}

export function buildCountryAutofillList(): CountryAutofillEntry[] {
  return Country.getAllCountries()
    .map((c) => {
      const code = c.isoCode.trim().toUpperCase();
      const allPhoneCodes = extractAllPhoneCodes(c.phonecode);
      return {
        code,
        name: c.name.trim(),
        phoneCode: allPhoneCodes[0] ?? "",
        allPhoneCodes,
        aliases: COUNTRY_SEARCH_ALIASES[code] ?? [],
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
}

export const COUNTRY_AUTOFILL_LIST: CountryAutofillEntry[] = buildCountryAutofillList();

export function findExactCountryByCode(
  rawCode: string,
  list: CountryAutofillEntry[] = COUNTRY_AUTOFILL_LIST
): CountryAutofillEntry | null {
  const normalized = rawCode.trim().toUpperCase();
  if (normalized.length !== 2) return null;
  return list.find((c) => c.code === normalized) ?? null;
}

export function findExactCountryByName(
  rawName: string,
  list: CountryAutofillEntry[] = COUNTRY_AUTOFILL_LIST
): CountryAutofillEntry | null {
  const normalized = rawName.trim().toLowerCase();
  if (!normalized) return null;
  return (
    list.find((c) => c.name.toLowerCase() === normalized) ??
    list.find((c) => c.aliases.some((alias) => alias.toLowerCase() === normalized)) ??
    null
  );
}

export function findUniqueCountryByPhoneCode(
  rawPhoneCode: string,
  list: CountryAutofillEntry[] = COUNTRY_AUTOFILL_LIST
): CountryAutofillEntry | null {
  const target = phoneComparable(rawPhoneCode);
  if (!target) return null;
  const matches = list.filter((c) =>
    c.allPhoneCodes.some((p) => phoneComparable(p) === target)
  );
  return matches.length === 1 ? matches[0] : null;
}

export function resolveCountryMatch(
  values: { code?: string; country?: string; phoneCode?: string },
  list: CountryAutofillEntry[] = COUNTRY_AUTOFILL_LIST
): CountryAutofillEntry | null {
  if (values.code) {
    const byCode = findExactCountryByCode(values.code, list);
    if (byCode) return byCode;
  }
  if (values.country) {
    const byName = findExactCountryByName(values.country, list);
    if (byName) return byName;
  }
  if (values.phoneCode) {
    const byPhone = findUniqueCountryByPhoneCode(values.phoneCode, list);
    if (byPhone) return byPhone;
  }
  return null;
}

function scoreEntry(
  entry: CountryAutofillEntry,
  query: string,
  mode: CountryAutofillField
): number | null {
  const q = query.trim().toLowerCase();
  const qUpper = q.toUpperCase();
  const nameLower = entry.name.toLowerCase();
  const phoneQ = phoneComparable(query);

  if (mode === "code") {
    if (entry.code === qUpper) return 0;
    if (entry.code.startsWith(qUpper)) return 10;
    if (nameLower.startsWith(q)) return 20;
    if (entry.aliases.some((a) => a === q)) return 25;
    if (entry.aliases.some((a) => a.startsWith(q))) return 30;
    if (entry.code.includes(qUpper)) return 40;
    if (nameLower.includes(q)) return 50;
    if (phoneQ && entry.allPhoneCodes.some((p) => phoneComparable(p).includes(phoneQ))) return 60;
    return null;
  }

  if (mode === "phoneCode") {
    if (phoneQ) {
      const exactPrimary = phoneComparable(entry.phoneCode) === phoneQ;
      const exactAny = entry.allPhoneCodes.some((p) => phoneComparable(p) === phoneQ);
      if (exactPrimary) return POPULAR_SHARED_PHONE_ORDER.has(entry.code) ? 0 : 1;
      if (exactAny) return 5;
      if (entry.allPhoneCodes.some((p) => phoneComparable(p).startsWith(phoneQ))) {
        return POPULAR_SHARED_PHONE_ORDER.has(entry.code) ? 10 : 12;
      }
      if (entry.allPhoneCodes.some((p) => phoneComparable(p).includes(phoneQ))) return 25;
    }
    if (entry.code === qUpper) return 30;
    if (nameLower.startsWith(q)) return 40;
    if (nameLower.includes(q)) return 50;
    if (entry.aliases.some((a) => a.includes(q))) return 55;
    return null;
  }

  // mode === "country"
  if (nameLower === q) return 0;
  if (entry.aliases.some((a) => a === q)) return 2;
  if (nameLower.startsWith(q)) return 10;
  if (nameLower.split(/[\s()-]+/).some((word) => word.startsWith(q))) return 15;
  if (entry.aliases.some((a) => a.startsWith(q))) return 18;
  if (entry.code === qUpper) return 22;
  if (nameLower.includes(q)) return 30;
  if (entry.aliases.some((a) => a.includes(q))) return 35;
  if (entry.code.includes(qUpper)) return 40;
  if (phoneQ && entry.allPhoneCodes.some((p) => phoneComparable(p).includes(phoneQ))) return 50;
  return null;
}

export function searchCountries(
  query: string,
  mode: CountryAutofillField,
  list: CountryAutofillEntry[] = COUNTRY_AUTOFILL_LIST,
  limit = 250
): CountryAutofillEntry[] {
  const q = query.trim();
  if (!q) return list.slice(0, limit);

  const scored: Array<{ entry: CountryAutofillEntry; score: number }> = [];
  for (const entry of list) {
    const score = scoreEntry(entry, q, mode);
    if (score !== null) scored.push({ entry, score });
  }

  scored.sort((a, b) => {
    if (a.score !== b.score) return a.score - b.score;
    return a.entry.name.localeCompare(b.entry.name, undefined, { sensitivity: "base" });
  });

  return scored.slice(0, limit).map((item) => item.entry);
}
