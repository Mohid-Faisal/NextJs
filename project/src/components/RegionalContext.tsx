"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { clearOrgCurrentCache, fetchOrgCurrentCached } from "@/lib/clientSession";
import {
  FALLBACK_RATES,
  convertCurrency,
  formatCurrencyValue,
  formatDateInTimezone,
} from "@/lib/currency";

type RegionalContextValue = {
  currency: string;
  countryCode: string;
  timeZone: string;
  autoExchangeRates: boolean;
  usdRates: Record<string, number>;
  ratesUpdatedAt: string | null;
  loading: boolean;
  refreshRegional: () => Promise<void>;
  refreshRates: () => Promise<void>;
  convert: (amount: number, fromCurrency?: string, toCurrency?: string) => number;
  formatMoney: (amount: number, fromCurrency?: string, toCurrency?: string) => string;
  formatDateTime: (dateInput: string | number | Date) => string;
};

const RegionalContext = createContext<RegionalContextValue>({
  currency: "PKR",
  countryCode: "PK",
  timeZone: "Asia/Karachi",
  autoExchangeRates: true,
  usdRates: FALLBACK_RATES,
  ratesUpdatedAt: null,
  loading: true,
  refreshRegional: async () => {},
  refreshRates: async () => {},
  convert: (amount) => amount,
  formatMoney: (amount, fromCurrency) => formatCurrencyValue(amount, fromCurrency || "PKR"),
  formatDateTime: (dateInput) => formatDateInTimezone(dateInput, "Asia/Karachi"),
});

export function RegionalProvider({ children }: { children: React.ReactNode }) {
  const [currency, setCurrency] = useState("PKR");
  const [countryCode, setCountryCode] = useState("PK");
  const [timeZone, setTimeZone] = useState("Asia/Karachi");
  const [autoExchangeRates, setAutoExchangeRates] = useState(true);
  const [usdRates, setUsdRates] = useState<Record<string, number>>(FALLBACK_RATES);
  const [ratesUpdatedAt, setRatesUpdatedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshRates = useCallback(async () => {
    try {
      const res = await fetch("/api/currency/rates?base=USD");
      if (res.ok) {
        const data = await res.json();
        if (data?.usdRates) {
          setUsdRates(data.usdRates);
        }
        if (data?.updatedAt) {
          setRatesUpdatedAt(data.updatedAt);
        }
      }
    } catch {
      // Keep fallback/previous rates
    }
  }, []);

  const loadRegional = useCallback(async (force: boolean) => {
    setLoading(true);
    try {
      if (force) clearOrgCurrentCache();
      const data = await fetchOrgCurrentCached({ force });
      const org = data?.organization;
      const reg = data?.regional;
      if (org?.currency) setCurrency(org.currency);
      if (reg?.countryCode) setCountryCode(reg.countryCode);
      if (reg?.timeZone) setTimeZone(reg.timeZone);
      if (typeof reg?.autoExchangeRates === "boolean") {
        setAutoExchangeRates(reg.autoExchangeRates);
      }
    } catch {
      // Ignore transient errors
    } finally {
      setLoading(false);
    }
  }, []);

  const refreshRegional = useCallback(() => loadRegional(true), [loadRegional]);

  useEffect(() => {
    void Promise.all([loadRegional(false), refreshRates()]);
  }, [loadRegional, refreshRates]);

  const convert = useCallback(
    (amount: number, fromCurrency?: string, toCurrency?: string) => {
      const from = fromCurrency || currency;
      const to = toCurrency || currency;
      if (!autoExchangeRates && from === to) return amount;
      return convertCurrency(amount, from, to, usdRates);
    },
    [currency, autoExchangeRates, usdRates]
  );

  const formatMoney = useCallback(
    (amount: number, fromCurrency?: string, toCurrency?: string) => {
      const target = toCurrency || currency;
      const converted = convert(amount, fromCurrency || target, target);
      return formatCurrencyValue(converted, target);
    },
    [currency, convert]
  );

  const formatDateTime = useCallback(
    (dateInput: string | number | Date) => formatDateInTimezone(dateInput, timeZone),
    [timeZone]
  );

  return (
    <RegionalContext.Provider
      value={{
        currency,
        countryCode,
        timeZone,
        autoExchangeRates,
        usdRates,
        ratesUpdatedAt,
        loading,
        refreshRegional,
        refreshRates,
        convert,
        formatMoney,
        formatDateTime,
      }}
    >
      {children}
    </RegionalContext.Provider>
  );
}

export function useRegional() {
  return useContext(RegionalContext);
}
