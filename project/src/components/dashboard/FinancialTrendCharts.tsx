"use client";

import { useId, useMemo, type ReactNode } from "react";
import {
  Area,
  AreaChart,
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  LabelList,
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
  "#0057FF",
  "#10B981",
  "#F59E0B",
  "#EF4444",
  "#8B5CF6",
  "#06B6D4",
  "#EC4899",
  "#64748B",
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
  icon?: ReactNode;
  tabs?: FinancialTrendTabOption[];
  onModeChange?: (mode: FinancialTrendMode) => void;
  headerRight?: ReactNode;
  subHeader?: ReactNode;
  darkTooltip?: boolean;
  loading?: boolean;
  height?: number;
  emptyText?: string;
  className?: string;
}

const DARK_TOOLTIP_STYLE = {
  backgroundColor: "#1F2937",
  border: "none",
  borderRadius: "8px",
  color: "#F9FAFB",
  fontSize: "12px",
} as const;

const LIGHT_TOOLTIP_STYLE = {
  borderRadius: "10px",
  border: "1px solid #e2e8f0",
  fontSize: "12px",
} as const;

/**
 * Shared AR/AP (AreaChart), Cash Flow (AreaChart), P&L (ComposedChart), and
 * Expenses (stacked ComposedChart + top total labels) trend chart card matching
 * the original dashboard and accounting report visuals.
 */
export function FinancialTrendChart({
  data,
  mode,
  currency,
  title = "Financial Trend",
  subtitle,
  icon,
  tabs,
  onModeChange,
  headerRight,
  subHeader,
  darkTooltip = false,
  loading = false,
  height = 300,
  emptyText = "No trend data available for the selected period.",
  className,
}: FinancialTrendChartProps) {
  const uid = useId().replace(/:/g, "");
  const gradReceivable = `gradRec-${uid}`;
  const gradPayable = `gradPay-${uid}`;
  const gradInflow = `gradIn-${uid}`;
  const gradOutflow = `gradOut-${uid}`;

  const tooltipStyle = darkTooltip ? DARK_TOOLTIP_STYLE : LIGHT_TOOLTIP_STYLE;
  const formatVal = (value: unknown) => {
    const n = Number(value || 0);
    return currency ? `${currency} ${n.toLocaleString()}` : formatMoney(n);
  };

  const renderChart = () => {
    if (mode === "ar_ap") {
      return (
        <AreaChart data={data} margin={{ top: 8, right: 12, left: 4, bottom: 4 }}>
          <defs>
            <linearGradient id={gradReceivable} x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#10B981" stopOpacity={0.75} />
              <stop offset="95%" stopColor="#10B981" stopOpacity={0.08} />
            </linearGradient>
            <linearGradient id={gradPayable} x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#EF4444" stopOpacity={0.75} />
              <stop offset="95%" stopColor="#EF4444" stopOpacity={0.08} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="#374151" opacity={0.1} />
          <XAxis dataKey="month" stroke="#6B7280" fontSize={11} minTickGap={16} />
          <YAxis
            stroke="#6B7280"
            fontSize={11}
            width={52}
            tickFormatter={(v: number) => formatCompact(Number(v || 0))}
            tickMargin={6}
          />
          <Tooltip
            contentStyle={tooltipStyle}
            formatter={(value: unknown, name: unknown) => [
              formatVal(value),
              name === "receivable" ? "Receivable" : "Payable",
            ]}
          />
          <Legend
            wrapperStyle={{ fontSize: "12px" }}
            formatter={(value: string) =>
              value === "receivable" ? "Receivable" : "Payable"
            }
          />
          <Area
            type="monotone"
            dataKey="receivable"
            stroke="#10B981"
            strokeWidth={2.5}
            fill={`url(#${gradReceivable})`}
            name="receivable"
          />
          <Area
            type="monotone"
            dataKey="payable"
            stroke="#EF4444"
            strokeWidth={2.5}
            fill={`url(#${gradPayable})`}
            name="payable"
          />
        </AreaChart>
      );
    }

    if (mode === "cashflow") {
      return (
        <AreaChart data={data} margin={{ top: 8, right: 12, left: 4, bottom: 4 }}>
          <defs>
            <linearGradient id={gradInflow} x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#10B981" stopOpacity={0.75} />
              <stop offset="95%" stopColor="#10B981" stopOpacity={0.08} />
            </linearGradient>
            <linearGradient id={gradOutflow} x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#F59E0B" stopOpacity={0.75} />
              <stop offset="95%" stopColor="#F59E0B" stopOpacity={0.08} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="#374151" opacity={0.1} />
          <XAxis dataKey="month" stroke="#6B7280" fontSize={11} minTickGap={16} />
          <YAxis
            stroke="#6B7280"
            fontSize={11}
            width={52}
            tickFormatter={(v: number) => formatCompact(Number(v || 0))}
            tickMargin={6}
          />
          <Tooltip
            contentStyle={tooltipStyle}
            formatter={(value: unknown, name: unknown) => [formatVal(value), String(name ?? "")]}
          />
          <Legend wrapperStyle={{ fontSize: "12px" }} />
          <Area
            type="monotone"
            dataKey="cashInflow"
            name="Cash Inflow"
            stroke="#10B981"
            strokeWidth={2.5}
            fill={`url(#${gradInflow})`}
          />
          <Area
            type="monotone"
            dataKey="cashOutflow"
            name="Cash Outflow"
            stroke="#F59E0B"
            strokeWidth={2.5}
            fill={`url(#${gradOutflow})`}
          />
        </AreaChart>
      );
    }

    if (mode === "expenses") {
      return (
        <ComposedChart data={data} margin={{ top: 24, right: 16, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" className="dark:opacity-20" />
          <XAxis dataKey="month" tick={{ fontSize: 11 }} />
          <YAxis
            tickFormatter={(v: number) => formatCompact(Number(v || 0))}
            tick={{ fontSize: 11 }}
            width={52}
          />
          <Tooltip
            formatter={(value: unknown, name: unknown) => [formatVal(value), String(name ?? "")]}
            contentStyle={LIGHT_TOOLTIP_STYLE}
          />
          <Legend wrapperStyle={{ fontSize: "12px" }} />
          <Bar
            dataKey="operating"
            name="Operating / Direct"
            stackId="exp"
            fill="#f59e0b"
            radius={[0, 0, 0, 0]}
          />
          <Bar
            dataKey="vendor"
            name="Vendor Payments"
            stackId="exp"
            fill="#2563eb"
            radius={[4, 4, 0, 0]}
          />
          <Line
            type="monotone"
            dataKey="total"
            name="Total"
            stroke="#e11d48"
            strokeWidth={2}
            dot={{ r: 3 }}
          >
            <LabelList
              dataKey="total"
              position="top"
              offset={8}
              formatter={(v: unknown) => formatCompact(Number(v || 0))}
              style={{ fontSize: 11, fontWeight: 700, fill: "#be123c" }}
            />
          </Line>
        </ComposedChart>
      );
    }

    // pnl mode
    return (
      <ComposedChart data={data} margin={{ top: 8, right: 12, left: 4, bottom: 4 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#374151" opacity={0.1} />
        <XAxis dataKey="month" stroke="#6B7280" fontSize={11} minTickGap={16} />
        <YAxis
          stroke="#6B7280"
          fontSize={11}
          width={52}
          tickFormatter={(v: number) => formatCompact(Number(v || 0))}
          tickMargin={6}
        />
        <Tooltip
          contentStyle={tooltipStyle}
          formatter={(value: unknown, name: unknown) => [formatVal(value), String(name ?? "")]}
        />
        <Legend wrapperStyle={{ fontSize: "12px" }} />
        <Bar dataKey="revenue" name="Revenue" fill="#0057FF" radius={[4, 4, 0, 0]} />
        <Bar dataKey="expenses" name="Expenses" fill="#F43F5E" radius={[4, 4, 0, 0]} />
        <Line
          type="monotone"
          dataKey="netProfit"
          name="Net Profit"
          stroke="#10B981"
          strokeWidth={2.5}
          dot={{ r: 3 }}
        />
      </ComposedChart>
    );
  };

  return (
    <Card className={cn("border-gray-200 dark:border-gray-700 rounded-2xl", className)}>
      <CardHeader className="pb-2">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="text-base sm:text-lg font-semibold text-gray-800 dark:text-white flex items-center gap-2">
              {icon}
              {title}
            </CardTitle>
            {subtitle && (
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">{subtitle}</p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {tabs && tabs.length > 0 && onModeChange && (
              <div className="inline-flex rounded-lg bg-slate-100 dark:bg-slate-900/70 p-1">
                {tabs.map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => onModeChange(tab.id)}
                    className={cn(
                      "px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer",
                      mode === tab.id
                        ? "bg-white dark:bg-slate-800 text-[#0057FF] shadow-xs"
                        : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                    )}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            )}
            {headerRight}
          </div>
        </div>

        {subHeader && (
          <div className="mt-2 pb-2 border-b border-gray-100 dark:border-gray-700/70">
            {subHeader}
          </div>
        )}
      </CardHeader>

      <CardContent className="pt-1">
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
              {renderChart()}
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
  icon?: ReactNode;
  headerAction?: ReactNode;
  maxSlices?: number;
  loading?: boolean;
  emptyText?: string;
  onSliceClick?: (item: BreakdownPoint) => void;
  className?: string;
}

/**
 * Shared donut breakdown + center TOTAL overlay + legend list card matching
 * the original Overview, Financial Summary, and Expenses Detail visuals.
 */
export function BreakdownDonutCard({
  items,
  total: explicitTotal,
  currency,
  title = "Expense Breakdown",
  subtitle,
  icon,
  headerAction,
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
          sharePct: sum > 0 ? Math.round((otherAmount / sum) * 10000) / 100 : 0,
        },
      ],
      computedTotal: sum,
    };
  }, [items, explicitTotal, maxSlices]);

  return (
    <Card className={cn("border-gray-200 dark:border-gray-700 rounded-2xl flex flex-col", className)}>
      <CardHeader className="pb-1.5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <CardTitle className="text-base font-semibold text-gray-800 dark:text-white flex items-center gap-1.5">
              {icon}
              {title}
            </CardTitle>
            {subtitle && (
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">{subtitle}</p>
            )}
          </div>
          {headerAction}
        </div>
      </CardHeader>
      <CardContent className="flex-1 flex flex-col justify-between pt-1">
        {loading ? (
          <div className="flex-1 flex items-center justify-center min-h-[200px]">
            <div className="w-24 h-24 rounded-full border-4 border-slate-200 dark:border-slate-700 border-t-[#0057FF] animate-spin" />
          </div>
        ) : slices.length === 0 ? (
          <div className="flex-1 flex items-center justify-center text-xs text-gray-400 min-h-[200px]">
            {emptyText}
          </div>
        ) : (
          <div className="flex-1 flex flex-col justify-between gap-2">
            <div className="h-[195px] w-full relative">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={slices as unknown as Record<string, unknown>[]}
                    dataKey="amount"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={50}
                    outerRadius={78}
                    paddingAngle={2}
                    label={({ percent }: { percent?: number }) =>
                      percent && percent >= 0.06 ? `${Math.round(percent * 100)}%` : ""
                    }
                    labelLine={false}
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
                    formatter={(value: unknown, _name: unknown, item: { payload?: BreakdownPoint }) => {
                      const amt = Number(value || 0);
                      const pct =
                        computedTotal > 0
                          ? Math.round((amt / computedTotal) * 10000) / 100
                          : 0;
                      const formatted = currency
                        ? formatMoney(amt, { currency })
                        : amt.toLocaleString("en-US", {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          });
                      return [`${formatted} (${pct}%)`, item?.payload?.name || "Account"];
                    }}
                    contentStyle={LIGHT_TOOLTIP_STYLE}
                  />
                </PieChart>
              </ResponsiveContainer>
              <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                <span className="text-[9px] font-semibold uppercase tracking-wider text-slate-400">
                  Total
                </span>
                <span className="text-sm font-bold text-slate-900 dark:text-white tabular-nums">
                  {formatCompact(computedTotal)}
                </span>
              </div>
            </div>

            <div className="space-y-1.5 max-h-[120px] overflow-y-auto pr-1">
              {slices.map((slice, idx) => {
                const pct =
                  slice.sharePct ??
                  (computedTotal > 0
                    ? Math.round((slice.amount / computedTotal) * 10000) / 100
                    : 0);
                return (
                  <div
                    key={slice.name}
                    onClick={() => onSliceClick?.(slice)}
                    className={cn(
                      "flex items-center justify-between gap-2 text-[11px] py-0.5 px-1 rounded-md",
                      onSliceClick &&
                        "cursor-pointer hover:bg-slate-50 dark:hover:bg-zinc-800/60"
                    )}
                  >
                    <div className="flex items-center gap-1.5 min-w-0 text-slate-700 dark:text-slate-300">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{
                          backgroundColor:
                            FINANCIAL_CHART_COLORS[
                              idx % FINANCIAL_CHART_COLORS.length
                            ],
                        }}
                      />
                      <span className="truncate">{slice.name}</span>
                    </div>
                    <span className="font-semibold text-slate-900 dark:text-white whitespace-nowrap tabular-nums">
                      {Number(slice.amount || 0).toLocaleString("en-US", {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}{" "}
                      <span className="text-slate-400 font-medium">({pct}%)</span>
                    </span>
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
