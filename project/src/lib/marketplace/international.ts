import { formatDateInTimezone } from "@/lib/currency";
import { MARKETPLACE_INTL_LOCALE, type MarketplaceLocale } from "./i18n";

type CountryBusinessProfile = {
  countryCode: string;
  countryName: string;
  dialCode: string;
  defaultCurrency: string;
  timeZone: string;
  postalLabel: string;
  regionLabel: string;
  verificationDocLabel: string;
  verificationPlaceholder: string;
};

type ProfileRow = [string, string, string, string, string, string, string, string, string];

const PROFILE_ROWS: readonly ProfileRow[] = [
  ["PK", "Pakistan", "+92", "PKR", "Asia/Karachi", "Postal Code", "Province", "SECP / NTN Registration #", "e.g. NTN-1234567-8 / SECP-00912"],
  ["AE", "United Arab Emirates", "+971", "AED", "Asia/Dubai", "P.O. Box / Postal", "Emirate", "DED Trade License / TRN #", "e.g. DED-884210 / TRN-100234"],
  ["SA", "Saudi Arabia", "+966", "SAR", "Asia/Riyadh", "National Postal Code", "Province", "CR Number / ZATCA VAT #", "e.g. CR-1010456789"],
  ["GB", "United Kingdom", "+44", "GBP", "Europe/London", "Postcode", "County", "Companies House / EORI / VAT #", "e.g. CH-09123456 / GB123456789"],
  ["US", "United States", "+1", "USD", "America/New_York", "ZIP Code", "State", "EIN / USDOT / FMC License #", "e.g. EIN-12-3456789 / USDOT-99210"],
  ["DE", "Germany", "+49", "EUR", "Europe/Berlin", "PLZ (Postal Code)", "Bundesland", "Handelsregister / EORI / USt-IdNr", "e.g. HRB-12345 / DE123456789"],
  ["CN", "China", "+86", "CNY", "Asia/Shanghai", "Postal Code", "Province", "USCC (Unified Social Credit Code)", "e.g. 91310000MA1FL1234X"],
  ["SG", "Singapore", "+65", "SGD", "Asia/Singapore", "Postal Code", "District", "ACRA UEN / GST #", "e.g. UEN-201912345K"],
];

const INTERNATIONAL_PROFILES: CountryBusinessProfile[] = PROFILE_ROWS.map(
  ([countryCode, countryName, dialCode, defaultCurrency, timeZone, postalLabel, regionLabel, verificationDocLabel, verificationPlaceholder]) => ({
    countryCode,
    countryName,
    dialCode,
    defaultCurrency,
    timeZone,
    postalLabel,
    regionLabel,
    verificationDocLabel,
    verificationPlaceholder,
  })
);

export const GLOBAL_TIMEZONES = [
  { value: "UTC", label: "UTC (Coordinated Universal Time)" },
  { value: "Asia/Karachi", label: "PKT · Asia/Karachi (UTC+5)" },
  { value: "Asia/Dubai", label: "GST · Asia/Dubai (UTC+4)" },
  { value: "Asia/Riyadh", label: "AST · Asia/Riyadh (UTC+3)" },
  { value: "Europe/London", label: "GMT/BST · Europe/London" },
  { value: "Europe/Berlin", label: "CET · Europe/Berlin" },
  { value: "America/New_York", label: "EST/EDT · America/New_York" },
  { value: "Asia/Shanghai", label: "CST · Asia/Shanghai (UTC+8)" },
  { value: "Asia/Singapore", label: "SGT · Asia/Singapore (UTC+8)" },
] as const;

export function getCountryBusinessProfile(countryName?: string | null): CountryBusinessProfile {
  const q = (countryName || "").trim().toLowerCase();
  const matched = INTERNATIONAL_PROFILES.find(
    (p) => p.countryName.toLowerCase() === q || p.countryCode.toLowerCase() === q
  );
  return (
    matched ?? {
      countryCode: "GLOBAL",
      countryName: countryName || "International",
      dialCode: "+",
      defaultCurrency: "USD",
      timeZone: "UTC",
      postalLabel: "Postal / ZIP Code",
      regionLabel: "State / Province",
      verificationDocLabel: "Business Registration / Tax ID / IATA / FIATA #",
      verificationPlaceholder: "e.g. REG-2026-001",
    }
  );
}

export function formatIntlDateTime(
  isoDate: string,
  locale: MarketplaceLocale = "en",
  timeZone = "UTC"
): string {
  return formatDateInTimezone(isoDate, timeZone, MARKETPLACE_INTL_LOCALE[locale] ?? "en-US");
}
