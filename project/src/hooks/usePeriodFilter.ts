"use client";

import { useCallback, useMemo, useState } from "react";
import {
  resolvePeriodDateRange,
  generateSubPeriods,
  type PeriodPreset,
} from "@/lib/accounts/periodDateRange";

export type DashboardPeriod =
  | PeriodPreset
  | "all"
  | "month"
  | "last3month"
  | "last6month"
  | "last12month"
  | "year"
  | "financialyear"
  | "custom";

export interface PeriodOptionItem {
  value: DashboardPeriod;
  label: string;
}

export const STANDARD_PERIOD_OPTIONS: PeriodOptionItem[] = [
  { value: "month", label: "This Month" },
  { value: "last3month", label: "Last 3 Months" },
  { value: "last6month", label: "Last 6 Months" },
  { value: "year", label: "Last 12 Months" },
  { value: "financialyear", label: "Financial Year" },
  { value: "custom", label: "Custom Range" },
];

export const REPORT_PERIOD_OPTIONS: PeriodOptionItem[] = [
  { value: "all", label: "All Time" },
  { value: "month", label: "This Month" },
  { value: "last3month", label: "Last 3 Months" },
  { value: "last6month", label: "Last 6 Months" },
  { value: "last12month", label: "Last 12 Months" },
  { value: "financialyear", label: "Financial Year" },
  { value: "custom", label: "Custom Range" },
];

export interface UsePeriodFilterOptions {
  initialPeriod?: DashboardPeriod;
  endOfMonth?: boolean;
  dateParamFormat?: "iso" | "ymd";
}

export interface UsePeriodFilterResult {
  period: DashboardPeriod;
  setPeriod: (next: DashboardPeriod) => void;
  customStartDate: string;
  setCustomStartDate: (value: string) => void;
  customEndDate: string;
  setCustomEndDate: (value: string) => void;
  startDate: string;
  endDate: string;
  dateRange: { from: Date; to: Date } | undefined;
  isReady: boolean;
  queryParams: { fromDate?: string; toDate?: string };
  reset: () => void;
  getSubPeriods: (
    granularity?: "monthly" | "quarterly"
  ) => Array<{ label: string; startDate: string; endDate: string }>;
}

function parseLocalDateBoundary(ymd: string, endOfDay: boolean): Date | null {
  if (!ymd || ymd.length !== 10) return null;
  const parts = ymd.split("-").map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return null;
  const [y, m, d] = parts;
  const dt = endOfDay
    ? new Date(y, m - 1, d, 23, 59, 59, 999)
    : new Date(y, m - 1, d, 0, 0, 0, 0);
  return Number.isNaN(dt.getTime()) ? null : dt;
}

/**
 * Unified date-range & accounting period filter hook built on
 * `@/lib/accounts/periodDateRange`. Prevents premature fetches when `custom`
 * is selected before both start/end dates are complete.
 */
export function usePeriodFilter(
  options: UsePeriodFilterOptions = {}
): UsePeriodFilterResult {
  const {
    initialPeriod = "month",
    endOfMonth = false,
    dateParamFormat = "iso",
  } = options;

  const [period, setPeriod] = useState<DashboardPeriod>(initialPeriod);
  const [customStartDate, setCustomStartDate] = useState("");
  const [customEndDate, setCustomEndDate] = useState("");

  const resolved = useMemo(() => {
    if (period === "all") {
      return {
        startDate: "",
        endDate: "",
        dateRange: undefined as { from: Date; to: Date } | undefined,
        isReady: true,
      };
    }

    if (period === "custom") {
      const from = parseLocalDateBoundary(customStartDate, false);
      const to = parseLocalDateBoundary(customEndDate, true);
      if (!from || !to) {
        return {
          startDate: customStartDate,
          endDate: customEndDate,
          dateRange: undefined as { from: Date; to: Date } | undefined,
          isReady: false,
        };
      }
      return {
        startDate: customStartDate,
        endDate: customEndDate,
        dateRange: { from, to },
        isReady: true,
      };
    }

    const { startDate, endDate } = resolvePeriodDateRange(period, { endOfMonth });
    const from = parseLocalDateBoundary(startDate, false);
    const to = parseLocalDateBoundary(endDate, true);
    return {
      startDate,
      endDate,
      dateRange: from && to ? { from, to } : undefined,
      isReady: true,
    };
  }, [period, customStartDate, customEndDate, endOfMonth]);

  const queryParams = useMemo<{ fromDate?: string; toDate?: string }>(() => {
    if (!resolved.isReady || !resolved.dateRange) return {};
    if (dateParamFormat === "ymd") {
      return {
        ...(resolved.startDate ? { fromDate: resolved.startDate } : {}),
        ...(resolved.endDate ? { toDate: resolved.endDate } : {}),
      };
    }
    return {
      fromDate: resolved.dateRange.from.toISOString(),
      toDate: resolved.dateRange.to.toISOString(),
    };
  }, [resolved, dateParamFormat]);

  const reset = useCallback(() => {
    setPeriod(initialPeriod);
    setCustomStartDate("");
    setCustomEndDate("");
  }, [initialPeriod]);

  const getSubPeriods = useCallback(
    (granularity: "monthly" | "quarterly" = "monthly") => {
      if (!resolved.startDate || !resolved.endDate) return [];
      return generateSubPeriods(resolved.startDate, resolved.endDate, granularity);
    },
    [resolved.startDate, resolved.endDate]
  );

  return useMemo(
    () => ({
      period,
      setPeriod,
      customStartDate,
      setCustomStartDate,
      customEndDate,
      setCustomEndDate,
      startDate: resolved.startDate,
      endDate: resolved.endDate,
      dateRange: resolved.dateRange,
      isReady: resolved.isReady,
      queryParams,
      reset,
      getSubPeriods,
    }),
    [
      period,
      setPeriod,
      customStartDate,
      setCustomStartDate,
      customEndDate,
      setCustomEndDate,
      resolved.startDate,
      resolved.endDate,
      resolved.dateRange,
      resolved.isReady,
      queryParams,
      reset,
      getSubPeriods,
    ]
  );
}

export { resolvePeriodDateRange, generateSubPeriods, type PeriodPreset };
