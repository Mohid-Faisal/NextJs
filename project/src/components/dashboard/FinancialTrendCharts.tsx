"use client";

import { useMemo, type ReactNode } from "react";
import {
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn, formatCompact, formatMoney } from "@/lib/core/format";

export const FINANCIAL_CHART_COLORS = [
  "#2563eb",
  "#f97316",
  "#10b981",
  "#8b5cf6",
  "#ef4444",
  "#06b6d4",
  "#f59e0b",
  "#ec4899",
  "#64748b",
] as const;

export type FinancialTrendMode = "ar_ap" | "pnl" | "cashflow" | "expenses";

export interface FinancialTrendPoint {
  month: string;
  receivable?: number;
  payable?: number;
  revenue?: number;
  expenses?: number;
  netProfit?: number;
  cashInflow?: number;
  cashOutflow?: number;
  operating?: number;
  vendor?: number;
  total?: number;
}

export interface FinancialTrendTabOption {
  id: FinancialTrendMode;
  label: string;
}

export interface FinancialTrendChartProps {
  data: FinancialTrendPoint[];
  mode: FinancialTrendMode;
  currency?: string;
  title?: string;
  subtitle?: string;
  tabs?: FinancialTrendTabOption[];
  onModeChange?: (mode: FinancialTrendMode) => void;
  headerRight?: ReactNode;
  loading?: boolean;
  height?: number;
  emptyText?: string;
  className?: string;
}

interface SeriesSpec {
  key: keyof FinancialTrendPoint;
  label: string;
  color: string;
  type: "bar" | "line";
  stackId?: string;
}

const MODE_SERIES: Record<FinancialTrendMode, SeriesSpec[]> = {
  ar_ap: [
    { key: "receivable", label: "Receivables (AR)", color: "#2563eb", type: "bar" },
    { key: "payable", label: "Payables (AP)", color: "#f97316", type: "bar" },
  ],
  pnl: [
    { key: "revenue", label: "Revenue", color: "#10b981", type: "bar" },
    { key: "expenses", label: "Expenses", color: "#ef4444", type: "bar" },
    { key: "netProfit", label: "Net Profit", color: "#2563eb", type: "line" },
  ],
  cashflow: [
    { key: "cashInflow", label: "Cash Inflow", color: "#10b981", type: "bar" },
    { key: "cashOutflow", label: "Cash Outflow", color: "#f97316", type: "bar" },
  ],
  expenses: [
    {
      key: "operating",
      label: "Operating Expenses",
      color: "#2563eb",
      type: "bar",
      stackId: "exp",
    },
    {
      key: "vendor",
      label: "Vendor Payments",
      color: "#f97316",
      type: "bar",
      stackId: "exp",
    },
    { key: "total", label: "Total", color: "#10b981", type: "line" },
  ],
};

/**
 * Shared AR/AP, P&L, Cash Flow, and Expenses trend ComposedChart card used
 * across Overview, Financial Summary, and Expenses Detail pages.
 */
export function FinancialTrendChart({
  data,
  mode,
  currency,
  title = "Financial Trend",
  subtitle,
  tabs,
  onModeChange,
  headerRight,
  loading = false,
  height = 300,
  emptyText = "No trend data available for the selected period.",
  className,
}: FinancialTrendChartProps) {
  const series = MODE_SERIES[mode];

  return (
    <Card className={cn("border-slate-200/80 dark:border-zinc-800", className)}>
      <CardHeader className="pb-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <CardTitle className="text-base font-semibold">{title}</CardTitle>
          {subtitle && (
            <p className="text-xs text-muted-foreground mt-0.5">{subtitle}</p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {tabs && tabs.length > 0 && onModeChange && (
            <div className="inline-flex rounded-lg bg-slate-100 dark:bg-zinc-800 p-0.5">
              {tabs.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onModeChange(tab.id)}
                  className={cn(
                    "px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer",
                    mode === tab.id
                      ? "bg-white dark:bg-zinc-900 text-slate-900 dark:text-white shadow-xs"
                      : "text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white"
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          )}
          {headerRight}
        </div>
      </CardHeader>

      <CardContent>
        {loading ? (
          <div
            style={{ height }}
            className="w-full animate-pulse rounded-lg bg-slate-100 dark:bg-zinc-800/70"
          />
        ) : data.length === 0 ? (
          <div
            style={{ height }}
            className="flex items-center justify-center text-sm text-muted-foreground"
          >
            {emptyText}
          </div>
        ) : (
          <div style={{ width: "100%", height }}>
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={data}
                margin={{ top: 8, right: 12, left: 0, bottom: 4 }}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  vertical={false}
                  stroke="#e2e8f0"
                />
                <XAxis
                  dataKey="month"
                  tick={{ fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tickFormatter={(v: number) => formatCompact(Number(v || 0))}
                  tick={{ fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  width={54}
                />
                <Tooltip
                  formatter={(value: unknown, name: unknown) => [
                    formatMoney(Number(value || 0), { currency }),
                    String(name ?? ""),
                  ]}
                  contentStyle={{
                    borderRadius: 10,
                    border: "1px solid #e2e8f0",
                    fontSize: 12,
                  }}
                />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                {series.map((s) =>
                  s.type === "bar" ? (
                    <Bar
                      key={s.key}
                      dataKey={s.key}
                      name={s.label}
                      fill={s.color}
                      stackId={s.stackId}
                      radius={[4, 4, 0, 0]}
                      maxBarSize={36}
                    />
                  ) : (
                    <Line
                      key={s.key}
                      type="monotone"
                      dataKey={s.key}
                      name={s.label}
                      stroke={s.color}
                      strokeWidth={2.5}
                      dot={{ r: 3 }}
                    />
                  )
                )}
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export interface BreakdownPoint {
  name: string;
  amount: number;
  count?: number;
  sharePct?: number;
}

export interface BreakdownDonutCardProps {
  items: BreakdownPoint[];
  total?: number;
  currency?: string;
  title?: string;
  subtitle?: string;
  maxSlices?: number;
  loading?: boolean;
  emptyText?: string;
  onSliceClick?: (item: BreakdownPoint) => void;
  className?: string;
}

/**
 * Shared donut breakdown + legend list card for Expense / Revenue category splits.
 */
export function BreakdownDonutCard({
  items,
  total: explicitTotal,
  currency,
  title = "Expense Breakdown",
  subtitle,
  maxSlices = 7,
  loading = false,
  emptyText = "No breakdown data for this period.",
  onSliceClick,
  className,
}: BreakdownDonutCardProps) {
  const { slices, computedTotal } = useMemo(() => {
    const positive = items.filter((i) => Number(i.amount) > 0);
    const sum =
      explicitTotal ??
      positive.reduce((acc, item) => acc + Number(item.amount || 0), 0);

    if (positive.length <= maxSlices) {
      return { slices: positive, computedTotal: sum };
    }

    const head = positive.slice(0, maxSlices);
    const tail = positive.slice(maxSlices);
    const otherAmount = tail.reduce((s, x) => s + Number(x.amount || 0), 0);
    const otherCount = tail.reduce((s, x) => s + Number(x.count || 0), 0);

    return {
      slices: [
        ...head,
        {
          name: "Other",
          amount: Math.round(otherAmount * 100) / 100,
          count: otherCount > 0 ? otherCount : undefined,
          sharePct: sum > 0 ? (otherAmount / sum) * 100 : 0,
        },
      ],
      computedTotal: sum,
    };
  }, [items, explicitTotal, maxSlices]);

  return (
    <Card className={cn("border-slate-200/80 dark:border-zinc-800", className)}>
      <CardHeader className="pb-2">
        <CardTitle className="text-base font-semibold">{title}</CardTitle>
        {subtitle && (
          <p className="text-xs text-muted-foreground">{subtitle}</p>
        )}
      </CardHeader>
      <CardContent>
        {loading ? (
          <div className="h-[280px] w-full animate-pulse rounded-lg bg-slate-100 dark:bg-zinc-800/70" />
        ) : slices.length === 0 ? (
          <div className="h-[260px] flex items-center justify-center text-sm text-muted-foreground">
            {emptyText}
          </div>
        ) : (
          <div className="space-y-3">
            <div className="h-[190px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={slices as unknown as Record<string, unknown>[]}
                    dataKey="amount"
                    nameKey="name"
                    innerRadius={52}
                    outerRadius={80}
                    paddingAngle={2}
                    onClick={(entry) =>
                      onSliceClick?.(entry as unknown as BreakdownPoint)
                    }
                  >
                    {slices.map((slice, idx) => (
                      <Cell
                        key={slice.name}
                        fill={
                          FINANCIAL_CHART_COLORS[
                            idx % FINANCIAL_CHART_COLORS.length
                          ]
                        }
                        className={onSliceClick ? "cursor-pointer" : undefined}
                      />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(value: unknown, name: unknown) => [
                      formatMoney(Number(value || 0), { currency }),
                      String(name ?? ""),
                    ]}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>

            <div className="space-y-1.5 max-h-[170px] overflow-y-auto pr-1">
              {slices.map((slice, idx) => {
                const pct =
                  slice.sharePct ??
                  (computedTotal > 0
                    ? (slice.amount / computedTotal) * 100
                    : 0);
                return (
                  <div
                    key={slice.name}
                    onClick={() => onSliceClick?.(slice)}
                    className={cn(
                      "flex items-center justify-between gap-2 text-xs py-1 px-1.5 rounded-md",
                      onSliceClick &&
                        "cursor-pointer hover:bg-slate-50 dark:hover:bg-zinc-800/60"
                    )}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{
                          backgroundColor:
                            FINANCIAL_CHART_COLORS[
                              idx % FINANCIAL_CHART_COLORS.length
                            ],
                        }}
                      />
                      <span className="truncate font-medium text-slate-700 dark:text-zinc-200">
                        {slice.name}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0 tabular-nums">
                      <span className="font-semibold text-slate-900 dark:text-white">
                        {formatMoney(slice.amount, { currency })}
                      </span>
                      <span className="text-muted-foreground w-10 text-right">
                        {pct.toFixed(1)}%
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
