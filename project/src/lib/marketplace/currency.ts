import {
  convertCurrency as baseConvertCurrency,
  FALLBACK_RATES,
} from "@/lib/currency";
import { MARKETPLACE_INTL_LOCALE, type MarketplaceLocale } from "./i18n";
import { SUPPORTED_CURRENCIES } from "./types";

const DEFAULT_USD_RATES: Record<string, number> = Object.fromEntries(
  SUPPORTED_CURRENCIES.map((code) => [code, FALLBACK_RATES[code] ?? 1])
);

export type ExchangeRateSnapshot = {
  base: "USD";
  rates: Record<string, number>;
  source: "live" | "fallback";
  updatedAt: string;
};

export function getDefaultUsdRates(): Record<string, number> {
  return { ...DEFAULT_USD_RATES };
}

export function convertCurrency(
  amount: number,
  fromCurrency: string,
  toCurrency: string,
  customRates?: Record<string, number>
): number {
  return baseConvertCurrency(
    amount,
    fromCurrency,
    toCurrency,
    customRates ?? DEFAULT_USD_RATES
  );
}

export function formatMoney(amount: number, currency: string, locale = "en"): string {
  const intlLocale = MARKETPLACE_INTL_LOCALE[locale as MarketplaceLocale] ?? "en-US";
  const rounded =
    amount >= 100
      ? Math.round(amount).toLocaleString(intlLocale)
      : amount.toLocaleString(intlLocale, { maximumFractionDigits: 2 });
  return `${currency.toUpperCase()} ${rounded}`;
}
