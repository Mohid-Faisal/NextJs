// Utility for IP-based geolocation currency matching, live exchange rates, and timezone/country defaults.

export type CurrencyMeta = {
  code: string;
  name: string;
  symbol: string;
};

export const SUPPORTED_CURRENCIES: CurrencyMeta[] = [
  { code: "USD", name: "US Dollar", symbol: "$" },
  { code: "PKR", name: "Pakistani Rupee", symbol: "Rs" },
  { code: "EUR", name: "Euro", symbol: "€" },
  { code: "GBP", name: "British Pound", symbol: "£" },
  { code: "AED", name: "UAE Dirham", symbol: "AED" },
  { code: "SAR", name: "Saudi Riyal", symbol: "SAR" },
  { code: "INR", name: "Indian Rupee", symbol: "₹" },
  { code: "CAD", name: "Canadian Dollar", symbol: "C$" },
  { code: "AUD", name: "Australian Dollar", symbol: "A$" },
  { code: "SGD", name: "Singapore Dollar", symbol: "S$" },
  { code: "CNY", name: "Chinese Yuan", symbol: "¥" },
  { code: "JPY", name: "Japanese Yen", symbol: "¥" },
  { code: "CHF", name: "Swiss Franc", symbol: "CHF" },
  { code: "NZD", name: "New Zealand Dollar", symbol: "NZ$" },
  { code: "HKD", name: "Hong Kong Dollar", symbol: "HK$" },
  { code: "BDT", name: "Bangladeshi Taka", symbol: "৳" },
  { code: "LKR", name: "Sri Lankan Rupee", symbol: "Rs" },
  { code: "OMR", name: "Omani Rial", symbol: "OMR" },
  { code: "QAR", name: "Qatari Riyal", symbol: "QAR" },
  { code: "KWD", name: "Kuwaiti Dinar", symbol: "KWD" },
  { code: "BHD", name: "Bahraini Dinar", symbol: "BHD" },
  { code: "TRY", name: "Turkish Lira", symbol: "₺" },
  { code: "MYR", name: "Malaysian Ringgit", symbol: "RM" },
  { code: "THB", name: "Thai Baht", symbol: "฿" },
  { code: "PHP", name: "Philippine Peso", symbol: "₱" },
  { code: "IDR", name: "Indonesian Rupiah", symbol: "Rp" },
  { code: "EGP", name: "Egyptian Pound", symbol: "E£" },
  { code: "ZAR", name: "South African Rand", symbol: "R" },
  { code: "BRL", name: "Brazilian Real", symbol: "R$" },
  { code: "MXN", name: "Mexican Peso", symbol: "MX$" },
  { code: "KRW", name: "South Korean Won", symbol: "₩" },
];

export const INTERNATIONAL_TIMEZONES = [
  { value: "UTC", label: "UTC · Coordinated Universal Time" },
  { value: "Asia/Karachi", label: "PKT · Asia/Karachi (UTC+5)" },
  { value: "Asia/Dubai", label: "GST · Asia/Dubai (UTC+4)" },
  { value: "Asia/Riyadh", label: "AST · Asia/Riyadh (UTC+3)" },
  { value: "Asia/Kolkata", label: "IST · Asia/Kolkata (UTC+5:30)" },
  { value: "Asia/Dhaka", label: "BST · Asia/Dhaka (UTC+6)" },
  { value: "Asia/Singapore", label: "SGT · Asia/Singapore (UTC+8)" },
  { value: "Asia/Shanghai", label: "CST · Asia/Shanghai (UTC+8)" },
  { value: "Asia/Tokyo", label: "JST · Asia/Tokyo (UTC+9)" },
  { value: "Europe/London", label: "GMT/BST · Europe/London" },
  { value: "Europe/Berlin", label: "CET/CEST · Europe/Berlin" },
  { value: "Europe/Paris", label: "CET/CEST · Europe/Paris" },
  { value: "Europe/Istanbul", label: "TRT · Europe/Istanbul (UTC+3)" },
  { value: "America/New_York", label: "EST/EDT · America/New_York" },
  { value: "America/Chicago", label: "CST/CDT · America/Chicago" },
  { value: "America/Los_Angeles", label: "PST/PDT · America/Los_Angeles" },
  { value: "America/Toronto", label: "EST/EDT · America/Toronto" },
  { value: "America/Sao_Paulo", label: "BRT · America/Sao_Paulo" },
  { value: "Australia/Sydney", label: "AEST/AEDT · Australia/Sydney" },
  { value: "Pacific/Auckland", label: "NZST/NZDT · Pacific/Auckland" },
  { value: "Africa/Cairo", label: "EET · Africa/Cairo" },
  { value: "Africa/Johannesburg", label: "SAST · Africa/Johannesburg" },
] as const;

export const FALLBACK_RATES: Record<string, number> = {
  USD: 1,
  PKR: 278.0,
  EUR: 0.92,
  GBP: 0.79,
  AED: 3.67,
  SAR: 3.75,
  INR: 83.5,
  BDT: 117.0,
  CAD: 1.37,
  AUD: 1.50,
  SGD: 1.34,
  CNY: 7.24,
  JPY: 154.0,
  CHF: 0.88,
  NZD: 1.66,
  HKD: 7.82,
  TRY: 34.0,
  MYR: 4.45,
  THB: 34.8,
  PHP: 58.5,
  IDR: 15900,
  EGP: 49.0,
  ZAR: 18.1,
  BRL: 5.75,
  MXN: 20.1,
  KRW: 1390,
  OMR: 0.385,
  QAR: 3.64,
  KWD: 0.307,
  BHD: 0.376,
  LKR: 295.0,
};

export function getCurrencyForCountry(countryCode: string | null): string {
  const code = (countryCode || "").toUpperCase().trim();
  if (!code) return "USD";

  // Mapping of common country codes to their default currencies
  const mapping: Record<string, string> = {
    US: "USD",
    PK: "PKR",
    IN: "INR",
    GB: "GBP",
    AE: "AED",
    SA: "SAR",
    CA: "CAD",
    AU: "AUD",
    CN: "CNY",
    JP: "JPY",
    SG: "SGD",
    NZ: "NZD",
    HK: "HKD",
    BD: "BDT",
    LK: "LKR",
    OM: "OMR",
    QA: "QAR",
    KW: "KWD",
    BH: "BHD",
    TR: "TRY",
    MY: "MYR",
    TH: "THB",
    PH: "PHP",
    ID: "IDR",
    EG: "EGP",
    CH: "CHF",
    ZA: "ZAR",
    BR: "BRL",
    MX: "MXN",
    KR: "KRW",
    // Eurozone countries
    AT: "EUR", BE: "EUR", CY: "EUR", EE: "EUR", FI: "EUR",
    FR: "EUR", DE: "EUR", GR: "EUR", IE: "EUR", IT: "EUR",
    LV: "EUR", LT: "EUR", LU: "EUR", MT: "EUR", NL: "EUR",
    PT: "EUR", SK: "EUR", SI: "EUR", ES: "EUR", HR: "EUR"
  };

  return mapping[code] || "USD"; // Default to USD for other countries
}

export function getTimezoneForCountry(countryCode: string | null): string {
  const code = (countryCode || "").toUpperCase().trim();
  const mapping: Record<string, string> = {
    PK: "Asia/Karachi",
    AE: "Asia/Dubai",
    SA: "Asia/Riyadh",
    IN: "Asia/Kolkata",
    BD: "Asia/Dhaka",
    SG: "Asia/Singapore",
    CN: "Asia/Shanghai",
    JP: "Asia/Tokyo",
    GB: "Europe/London",
    DE: "Europe/Berlin",
    FR: "Europe/Paris",
    IT: "Europe/Berlin",
    ES: "Europe/Berlin",
    NL: "Europe/Berlin",
    TR: "Europe/Istanbul",
    US: "America/New_York",
    CA: "America/Toronto",
    BR: "America/Sao_Paulo",
    AU: "Australia/Sydney",
    NZ: "Pacific/Auckland",
    EG: "Africa/Cairo",
    ZA: "Africa/Johannesburg",
  };
  return mapping[code] || "UTC";
}

export async function fetchExchangeRates(): Promise<Record<string, number>> {
  let rates: Record<string, number> = { ...FALLBACK_RATES };

  try {
    const res = await fetch("https://open.er-api.com/v6/latest/USD", {
      next: { revalidate: 3600 } // Cache rate for 1 hour in NextJS
    });
    if (res.ok) {
      const data = await res.json();
      if (data && data.rates) {
        rates = { ...rates, ...data.rates };
      }
    }
  } catch (err) {
    console.error("Failed to fetch live exchange rates, using fallbacks:", err);
  }

  return rates;
}

export function convertCurrency(
  amount: number,
  fromCurrency: string,
  toCurrency: string,
  rates: Record<string, number> = FALLBACK_RATES
): number {
  if (!Number.isFinite(amount)) return 0;
  const from = (fromCurrency || "USD").toUpperCase().trim();
  const to = (toCurrency || "USD").toUpperCase().trim();
  if (from === to) return amount;

  const fromRate = rates[from] ?? FALLBACK_RATES[from];
  const toRate = rates[to] ?? FALLBACK_RATES[to];
  if (!fromRate || !toRate) return amount;

  return (amount / fromRate) * toRate;
}

export function formatCurrencyValue(
  amount: number,
  currencyCode = "USD",
  locale = "en-US"
): string {
  const code = (currencyCode || "USD").toUpperCase().trim();
  try {
    return new Intl.NumberFormat(locale, {
      style: "currency",
      currency: code,
      maximumFractionDigits: code === "JPY" || code === "KRW" ? 0 : 2,
    }).format(amount);
  } catch {
    return `${code} ${amount.toLocaleString(locale, { maximumFractionDigits: 2 })}`;
  }
}

export function formatDateInTimezone(
  dateInput: string | number | Date,
  timeZone = "UTC",
  locale = "en-US"
): string {
  try {
    return new Intl.DateTimeFormat(locale, {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: timeZone || "UTC",
    }).format(new Date(dateInput));
  } catch {
    return new Date(dateInput).toLocaleString();
  }
}
