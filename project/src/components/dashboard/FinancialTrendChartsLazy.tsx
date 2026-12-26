"use client";

import dynamic from "next/dynamic";
import type {
  BreakdownDonutCardProps,
  FinancialTrendChartProps,
} from "./FinancialTrendCharts";

export const FINANCIAL_CHART_COLORS = [
  "#0057FF",
  "#10B981",
  "#F59E0B",
  "#EF4444",
  "#8B5CF6",
  "#06B6D4",
  "#EC4899",
  "#64748B",
] as const;

export const FinancialTrendChart = dynamic<FinancialTrendChartProps>(
  () => import("./FinancialTrendCharts").then((m) => m.FinancialTrendChart),
  {
    ssr: false,
    loading: () => (
      <div className="rounded-2xl border border-gray-200 dark:border-gray-700 bg-card min-h-[380px] animate-pulse" />
    ),
  }
);

export const BreakdownDonutCard = dynamic<BreakdownDonutCardProps>(
  () => import("./FinancialTrendCharts").then((m) => m.BreakdownDonutCard),
  {
    ssr: false,
    loading: () => (
      <div className="rounded-2xl border border-gray-200 dark:border-gray-700 bg-card min-h-[320px] flex items-center justify-center">
        <div className="w-24 h-24 rounded-full border-4 border-slate-200 dark:border-slate-700 border-t-[#0057FF] animate-spin" />
      </div>
    ),
  }
);
