"use client";

import React, { useState } from "react";
import {
  ResponsiveContainer,
  ComposedChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  PieChart,
  Pie,
  Cell,
  BarChart,
} from "recharts";
import type {
  AgingBucket,
  BreakdownItem,
  TimeSeriesPoint,
} from "@/lib/customers/customer360";
import { formatCompact, formatMoney } from "./customer360Types";

const CHART_PALETTE = [
  "#4f46e5",
  "#0ea5e9",
  "#10b981",
  "#f59e0b",
  "#8b5cf6",
  "#ec4899",
  "#14b8a6",
  "#f97316",
];

const DELIVERY_COLORS: Record<string, string> = {
  Delivered: "#10b981",
  "In Transit": "#3b82f6",
  "Out for Delivery": "#6366f1",
  "Arrived at Destination": "#14b8a6",
  Pending: "#f59e0b",
  Processed: "#0ea5e9",
  "On Hold": "#f97316",
  Returned: "#ec4899",
  Cancelled: "#94a3b8",
  LOST: "#ef4444",
  Failed: "#ef4444",
};

const INVOICE_COLORS: Record<string, string> = {
  Paid: "#10b981",
  Partial: "#3b82f6",
  Unpaid: "#f59e0b",
  Pending: "#f59e0b",
  Overdue: "#ef4444",
  Cancelled: "#94a3b8",
};

export function HealthScoreGauge({
  score,
  tier,
}: {
  score: number;
  tier: string;
}) {
  const clamped = Math.max(0, Math.min(100, score));
  const r = 34;
  const c = 2 * Math.PI * r;
  const offset = c - (clamped / 100) * c;

  const strokeColor =
    clamped >= 82
      ? "#10b981"
      : clamped >= 65
      ? "#3b82f6"
      : clamped >= 45
      ? "#f59e0b"
      : "#ef4444";

  const textColor =
    clamped >= 82
      ? "text-emerald-600 dark:text-emerald-400"
      : clamped >= 65
      ? "text-blue-600 dark:text-blue-400"
      : clamped >= 45
      ? "text-amber-600 dark:text-amber-400"
      : "text-rose-600 dark:text-rose-400";

  return (
    <div className="relative w-18 h-18 shrink-0 flex items-center justify-center">
      <svg className="w-18 h-18 -rotate-90" viewBox="0 0 84 84">
        <circle
          cx="42"
          cy="42"
          r={r}
          fill="none"
          stroke="currentColor"
          strokeWidth="7"
          className="text-slate-200/80 dark:text-zinc-700/80"
        />
        <circle
          cx="42"
          cy="42"
          r={r}
          fill="none"
          stroke={strokeColor}
          strokeWidth="7"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={offset}
          style={{ transition: "stroke-dashoffset 600ms ease-out" }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className={`text-xl font-black tabular-nums leading-none ${textColor}`}>
          {clamped}
        </span>
        <span className="text-[9px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mt-0.5">
          {tier}
        </span>
      </div>
    </div>
  );
}

export function RevenueTrendChart({
  data,
  currency,
}: {
  data: TimeSeriesPoint[];
  currency: string;
}) {
  const [mode, setMode] = useState<"financial" | "volume">("financial");
  const hasActivity = data.some(
    (d) => d.revenue > 0 || d.collected > 0 || d.shipments > 0
  );

  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between gap-2 mb-2 flex-wrap">
        <div>
          <h4 className="text-sm font-bold text-slate-900 dark:text-white">
            {mode === "financial"
              ? "Revenue, Collections & Profit Trend"
              : "Shipment Volume & Weight Trend"}
          </h4>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Monthly trajectory across selected timeframe
          </p>
        </div>
        <div className="inline-flex bg-slate-100 dark:bg-zinc-800 p-0.5 rounded-lg border border-slate-200/70 dark:border-zinc-700/70">
          <button
            type="button"
            onClick={() => setMode("financial")}
            className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-all cursor-pointer ${
              mode === "financial"
                ? "bg-white dark:bg-zinc-700 text-indigo-600 dark:text-indigo-300 shadow-xs"
                : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
            }`}
          >
            Financials
          </button>
          <button
            type="button"
            onClick={() => setMode("volume")}
            className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-all cursor-pointer ${
              mode === "volume"
                ? "bg-white dark:bg-zinc-700 text-indigo-600 dark:text-indigo-300 shadow-xs"
                : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
            }`}
          >
            Volume
          </button>
        </div>
      </div>

      {!hasActivity ? (
        <div className="flex-1 min-h-[250px] flex items-center justify-center rounded-xl border border-dashed border-slate-200 dark:border-zinc-700 text-xs text-slate-400">
          No trend data recorded for this timeframe yet.
        </div>
      ) : (
        <div className="w-full flex-1 h-[255px] min-h-[255px]">
          <ResponsiveContainer width="100%" height="100%">
            {mode === "financial" ? (
              <ComposedChart
                data={data}
                margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke="#94a3b8"
                  strokeOpacity={0.2}
                  vertical={false}
                />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: "#64748b" }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: "#64748b" }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => formatCompact(Number(v))}
                  width={54}
                />
                <Tooltip
                  contentStyle={{
                    borderRadius: 12,
                    border: "1px solid rgba(148,163,184,0.25)",
                    backgroundColor: "rgba(15,23,42,0.95)",
                    color: "#f8fafc",
                    fontSize: 12,
                  }}
                  formatter={(value: unknown, name: unknown) => [
                    formatMoney(Number(value || 0), currency),
                    String(name),
                  ]}
                />
                <Bar
                  dataKey="revenue"
                  name="Billed Revenue"
                  fill="#4f46e5"
                  radius={[5, 5, 0, 0]}
                  maxBarSize={28}
                />
                <Bar
                  dataKey="collected"
                  name="Collected"
                  fill="#10b981"
                  radius={[5, 5, 0, 0]}
                  maxBarSize={28}
                />
                <Line
                  type="monotone"
                  dataKey="profit"
                  name="Gross Profit"
                  stroke="#f59e0b"
                  strokeWidth={2.5}
                  dot={{ r: 3, fill: "#f59e0b" }}
                  activeDot={{ r: 5 }}
                />
              </ComposedChart>
            ) : (
              <ComposedChart
                data={data}
                margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke="#94a3b8"
                  strokeOpacity={0.2}
                  vertical={false}
                />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: "#64748b" }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  yAxisId="left"
                  tick={{ fontSize: 11, fill: "#64748b" }}
                  axisLine={false}
                  tickLine={false}
                  width={36}
                  allowDecimals={false}
                />
                <YAxis
                  yAxisId="right"
                  orientation="right"
                  tick={{ fontSize: 11, fill: "#64748b" }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => `${formatCompact(Number(v))}kg`}
                  width={54}
                />
                <Tooltip
                  contentStyle={{
                    borderRadius: 12,
                    border: "1px solid rgba(148,163,184,0.25)",
                    backgroundColor: "rgba(15,23,42,0.95)",
                    color: "#f8fafc",
                    fontSize: 12,
                  }}
                  formatter={(value: unknown, name: unknown) => [
                    String(name).includes("Weight")
                      ? `${Number(value || 0).toFixed(1)} kg`
                      : `${Number(value || 0).toLocaleString()} shipments`,
                    String(name),
                  ]}
                />
                <Bar
                  yAxisId="left"
                  dataKey="shipments"
                  name="Shipments"
                  fill="#0ea5e9"
                  radius={[5, 5, 0, 0]}
                  maxBarSize={28}
                />
                <Line
                  yAxisId="right"
                  type="monotone"
                  dataKey="weight"
                  name="Total Weight"
                  stroke="#8b5cf6"
                  strokeWidth={2.5}
                  dot={{ r: 3, fill: "#8b5cf6" }}
                />
              </ComposedChart>
            )}
          </ResponsiveContainer>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3 mt-1.5 pt-1.5 border-t border-slate-100 dark:border-zinc-800 text-[11px] text-slate-500 dark:text-slate-400">
        {mode === "financial" ? (
          <>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-indigo-600" /> Billed Revenue
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500" /> Collected
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-0.5 bg-amber-500 rounded-full" /> Gross Profit
            </span>
          </>
        ) : (
          <>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-sky-500" /> Shipments
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-0.5 bg-violet-500 rounded-full" /> Weight (kg)
            </span>
          </>
        )}
      </div>
    </div>
  );
}

export function StatusDonutChart({
  title,
  items,
  variant = "delivery",
  currency,
}: {
  title: string;
  items: BreakdownItem[];
  variant?: "delivery" | "invoice" | "generic";
  currency: string;
}) {
  const colorMap =
    variant === "delivery"
      ? DELIVERY_COLORS
      : variant === "invoice"
      ? INVOICE_COLORS
      : {};

  const totalCount = items.reduce((s, i) => s + i.count, 0);

  if (items.length === 0) {
    return (
      <div className="flex flex-col h-full">
        <h4 className="text-sm font-bold text-slate-900 dark:text-white mb-2">
          {title}
        </h4>
        <div className="flex-1 min-h-[160px] flex items-center justify-center rounded-xl border border-dashed border-slate-200 dark:border-zinc-700 text-xs text-slate-400">
          No records yet
        </div>
      </div>
    );
  }

  const pieData = items.slice(0, 6).map((item) => ({
    key: item.key,
    label: item.label,
    count: item.count,
    value: item.value,
    weight: item.weight,
    sharePct: item.sharePct,
  }));

  return (
    <div className="flex flex-col h-full">
      <h4 className="text-sm font-bold text-slate-900 dark:text-white mb-2">
        {title}
      </h4>
      <div className="flex-1 flex items-center gap-2.5">
        <div className="w-28 h-28 shrink-0 relative">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={pieData}
                dataKey="count"
                nameKey="label"
                innerRadius={36}
                outerRadius={54}
                paddingAngle={2}
                strokeWidth={0}
              >
                {pieData.map((entry, idx) => (
                  <Cell
                    key={entry.key}
                    fill={
                      colorMap[entry.label] ||
                      CHART_PALETTE[idx % CHART_PALETTE.length]
                    }
                  />
                ))}
              </Pie>
              <Tooltip
                contentStyle={{
                  borderRadius: 10,
                  border: "none",
                  backgroundColor: "rgba(15,23,42,0.95)",
                  color: "#f8fafc",
                  fontSize: 11,
                }}
                formatter={(val: unknown, _name: unknown, item: any) => [
                  `${val} (${formatMoney(item?.payload?.value || 0, currency)})`,
                  item?.payload?.label || "",
                ]}
              />
            </PieChart>
          </ResponsiveContainer>
          <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
            <span className="text-base font-extrabold text-slate-900 dark:text-white tabular-nums leading-none">
              {totalCount}
            </span>
            <span className="text-[9px] text-slate-400 uppercase font-semibold mt-0.5">
              Total
            </span>
          </div>
        </div>

        <div className="flex-1 min-w-0 space-y-1.5">
          {items.slice(0, 5).map((item, idx) => {
            const dotColor =
              colorMap[item.label] || CHART_PALETTE[idx % CHART_PALETTE.length];
            const pct = totalCount > 0 ? Math.round((item.count / totalCount) * 100) : 0;
            return (
              <div
                key={item.key}
                className="flex items-center justify-between gap-2 text-xs"
              >
                <span className="inline-flex items-center gap-1.5 min-w-0">
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: dotColor }}
                  />
                  <span className="truncate text-slate-700 dark:text-slate-300 font-medium">
                    {item.label}
                  </span>
                </span>
                <span className="tabular-nums font-bold text-slate-900 dark:text-white shrink-0">
                  {item.count}{" "}
                  <span className="text-[10px] font-medium text-slate-400">
                    ({pct}%)
                  </span>
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function AgingChart({
  buckets,
  currency,
}: {
  buckets: AgingBucket[];
  currency: string;
}) {
  const colors = ["#10b981", "#f59e0b", "#f97316", "#ef4444"];
  const total = buckets.reduce((s, b) => s + b.amount, 0);

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h4 className="text-sm font-bold text-slate-900 dark:text-white">
            Accounts Receivable Aging
          </h4>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Live unpaid customer invoice exposure by age
          </p>
        </div>
        <span className="text-xs font-extrabold tabular-nums text-slate-900 dark:text-white">
          {formatMoney(total, currency)} open
        </span>
      </div>

      {/* Stacked proportion bar */}
      <div className="w-full h-3 rounded-full bg-slate-100 dark:bg-zinc-800 overflow-hidden flex">
        {total > 0 ? (
          buckets.map((b, i) =>
            b.amount > 0 ? (
              <div
                key={b.key}
                style={{
                  width: `${Math.max(3, b.sharePct)}%`,
                  backgroundColor: colors[i],
                }}
                title={`${b.label}: ${formatMoney(b.amount, currency)} (${b.count})`}
              />
            ) : null
          )
        ) : (
          <div className="w-full h-full bg-emerald-400/40 dark:bg-emerald-700/40" />
        )}
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {buckets.map((b, i) => (
          <div
            key={b.key}
            className="rounded-lg border border-slate-200/80 dark:border-zinc-800 bg-slate-50/70 dark:bg-zinc-900/60 p-2"
          >
            <div className="flex items-center gap-1.5">
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: colors[i] }}
              />
              <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                {b.label}
              </span>
            </div>
            <p className="text-sm font-extrabold tabular-nums text-slate-900 dark:text-white mt-1 truncate">
              {formatCompact(b.amount)}
            </p>
            <p className="text-[10px] text-slate-500 dark:text-slate-400">
              {b.count} inv · {b.sharePct.toFixed(0)}%
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}

export function HorizontalMixBars({
  title,
  subtitle,
  items,
  currency,
  maxItems = 6,
}: {
  title: string;
  subtitle?: string;
  items: BreakdownItem[];
  currency: string;
  maxItems?: number;
}) {
  const shown = items.slice(0, maxItems);
  const maxVal = Math.max(...shown.map((i) => i.value), 1);

  return (
    <div className="space-y-2">
      <div>
        <h4 className="text-sm font-bold text-slate-900 dark:text-white">
          {title}
        </h4>
        {subtitle && (
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            {subtitle}
          </p>
        )}
      </div>

      {shown.length === 0 ? (
        <div className="py-8 text-center rounded-xl border border-dashed border-slate-200 dark:border-zinc-700 text-xs text-slate-400">
          No data available for this selection.
        </div>
      ) : (
        <div className="space-y-2.5">
          {shown.map((item, idx) => {
            const pct = Math.max(4, (item.value / maxVal) * 100);
            const color = CHART_PALETTE[idx % CHART_PALETTE.length];
            return (
              <div key={item.key} className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                    {item.label}
                  </span>
                  <div className="flex items-center gap-2 shrink-0 tabular-nums">
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      {item.count} shpmt{item.weight > 0 ? ` · ${item.weight.toFixed(1)}kg` : ""}
                    </span>
                    <span className="font-bold text-slate-900 dark:text-white">
                      {currency} {formatCompact(item.value)}
                    </span>
                  </div>
                </div>
                <div className="h-2 rounded-full bg-slate-100 dark:bg-zinc-800 overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-500"
                    style={{ width: `${pct}%`, backgroundColor: color }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function VendorBarChart({
  items,
  currency,
}: {
  items: BreakdownItem[];
  currency: string;
}) {
  const shown = items.slice(0, 6).map((item) => ({
    key: item.key,
    label: item.label,
    count: item.count,
    value: item.value,
    weight: item.weight,
    sharePct: item.sharePct,
  }));
  if (shown.length === 0) {
    return (
      <div className="py-10 text-center rounded-xl border border-dashed border-slate-200 dark:border-zinc-700 text-xs text-slate-400">
        No carrier/vendor shipments in this period.
      </div>
    );
  }
  return (
    <div className="w-full h-[195px]">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={shown}
          layout="vertical"
          margin={{ top: 4, right: 16, left: 4, bottom: 4 }}
        >
          <CartesianGrid
            strokeDasharray="3 3"
            stroke="#94a3b8"
            strokeOpacity={0.2}
            horizontal={false}
          />
          <XAxis
            type="number"
            tick={{ fontSize: 10, fill: "#64748b" }}
            tickFormatter={(v) => formatCompact(Number(v))}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            type="category"
            dataKey="label"
            tick={{ fontSize: 11, fill: "#475569" }}
            width={92}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            contentStyle={{
              borderRadius: 10,
              border: "none",
              backgroundColor: "rgba(15,23,42,0.95)",
              color: "#f8fafc",
              fontSize: 12,
            }}
            formatter={(val: unknown) => [
              formatMoney(Number(val || 0), currency),
              "Revenue",
            ]}
          />
          <Bar dataKey="value" radius={[0, 6, 6, 0]} maxBarSize={22}>
            {shown.map((entry, idx) => (
              <Cell
                key={entry.key}
                fill={CHART_PALETTE[idx % CHART_PALETTE.length]}
              />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
