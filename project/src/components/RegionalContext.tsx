"use client";

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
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

  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const refreshRates = useCallback(async (signal?: AbortSignal) => {
    try {
      const res = await fetch("/api/currency/rates?base=USD", signal ? { signal } : undefined);
      if (res.ok && mountedRef.current) {
        const data = await res.json();
        if (!mountedRef.current) return;
        if (data?.usdRates) {
          setUsdRates(data.usdRates);
        }
        if (data?.updatedAt) {
          setRatesUpdatedAt(data.updatedAt);
        }
      }
    } catch {
      // Keep fallback/previous rates (or aborted on unmount)
    }
  }, []);

  const loadRegional = useCallback(async (force: boolean) => {
    setLoading(true);
    try {
      if (force) clearOrgCurrentCache();
      const data = await fetchOrgCurrentCached({ force });
      if (!mountedRef.current) return;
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
      if (mountedRef.current) setLoading(false);
    }
  }, []);

  const refreshRegional = useCallback(() => loadRegional(true), [loadRegional]);

  useEffect(() => {
    const controller = new AbortController();
    void Promise.all([loadRegional(false), refreshRates(controller.signal)]);
    return () => controller.abort();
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

  const value = useMemo<RegionalContextValue>(
    () => ({
      currency,
      countryCode,
      timeZone,
      autoExchangeRates,
      usdRates,
      ratesUpdatedAt,
      loading,
      refreshRegional,
      refreshRates: () => refreshRates(),
      convert,
      formatMoney,
      formatDateTime,
    }),
    [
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
    ]
  );

  return (
    <RegionalContext.Provider value={value}>
      {children}
    </RegionalContext.Provider>
  );
}

export function useRegional() {
  return useContext(RegionalContext);
}
