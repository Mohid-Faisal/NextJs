"use client";

import React, { useState } from "react";
import { Bar, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { AgingBucket, BreakdownItem, TimeSeriesPoint } from "@/lib/customers/customer360";
import {
  CHART_AXIS_TICK, CHART_GRID_PROPS, CHART_PALETTE, CHART_TOOLTIP_STYLE, ChartEmptyBox,
  ChartHeading, DELIVERY_COLORS, EntityBarChart, EntityDonutChart, HealthScoreGauge, INVOICE_COLORS,
} from "@/components/shared/entity360/charts";
import { SegmentedSwitch } from "@/components/shared/entity360/primitives";
import { formatCompact, formatMoney } from "./customer360Types";

export { HealthScoreGauge };

const AGING_COLORS = ["#10b981", "#f59e0b", "#f97316", "#ef4444"];

export function RevenueTrendChart({ data, currency }: { data: TimeSeriesPoint[]; currency: string }) {
  const [mode, setMode] = useState<"financial" | "volume">("financial");
  const hasActivity = data.some((d) => d.revenue > 0 || d.collected > 0 || d.shipments > 0);
  const legend =
    mode === "financial"
      ? [
          { label: "Billed Revenue", cls: "w-2.5 h-2.5 rounded-xs bg-indigo-600" },
          { label: "Collected", cls: "w-2.5 h-2.5 rounded-xs bg-emerald-500" },
          { label: "Gross Profit", cls: "w-2.5 h-0.5 bg-amber-500 rounded-full" },
        ]
      : [
          { label: "Shipments", cls: "w-2.5 h-2.5 rounded-xs bg-sky-500" },
          { label: "Weight (kg)", cls: "w-2.5 h-0.5 bg-violet-500 rounded-full" },
        ];

  return (
    <div className="flex flex-col h-full">
      <ChartHeading
        title={mode === "financial" ? "Revenue, Collections & Profit Trend" : "Shipment Volume & Weight Trend"}
        subtitle="Monthly trajectory across selected timeframe"
        right={<SegmentedSwitch size="sm" value={mode} onChange={setMode} options={[{ key: "financial", label: "Financials" }, { key: "volume", label: "Volume" }]} />}
      />
      {!hasActivity ? (
        <ChartEmptyBox text="No trend data recorded for this timeframe yet." minHeightClass="min-h-[250px]" />
      ) : (
        <div className="w-full flex-1 h-[255px] min-h-[255px]">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
              <CartesianGrid {...CHART_GRID_PROPS} />
              <XAxis dataKey="label" tick={CHART_AXIS_TICK} axisLine={false} tickLine={false} />
              {mode === "financial" ? (
                <>
                  <YAxis tick={CHART_AXIS_TICK} axisLine={false} tickLine={false} tickFormatter={(v) => formatCompact(Number(v))} width={54} />
                  <Tooltip contentStyle={CHART_TOOLTIP_STYLE} formatter={(value: unknown, name: unknown) => [formatMoney(Number(value || 0), currency), String(name)]} />
                  <Bar dataKey="revenue" name="Billed Revenue" fill="#4f46e5" radius={[5, 5, 0, 0]} maxBarSize={28} />
                  <Bar dataKey="collected" name="Collected" fill="#10b981" radius={[5, 5, 0, 0]} maxBarSize={28} />
                  <Line type="monotone" dataKey="profit" name="Gross Profit" stroke="#f59e0b" strokeWidth={2.5} dot={{ r: 3, fill: "#f59e0b" }} activeDot={{ r: 5 }} />
                </>
              ) : (
                <>
                  <YAxis yAxisId="left" tick={CHART_AXIS_TICK} axisLine={false} tickLine={false} width={36} allowDecimals={false} />
                  <YAxis yAxisId="right" orientation="right" tick={CHART_AXIS_TICK} axisLine={false} tickLine={false} tickFormatter={(v) => `${formatCompact(Number(v))}kg`} width={54} />
                  <Tooltip
                    contentStyle={CHART_TOOLTIP_STYLE}
                    formatter={(value: unknown, name: unknown) => [
                      String(name).includes("Weight") ? `${Number(value || 0).toFixed(1)} kg` : `${Number(value || 0).toLocaleString()} shipments`,
                      String(name),
                    ]}
                  />
                  <Bar yAxisId="left" dataKey="shipments" name="Shipments" fill="#0ea5e9" radius={[5, 5, 0, 0]} maxBarSize={28} />
                  <Line yAxisId="right" type="monotone" dataKey="weight" name="Total Weight" stroke="#8b5cf6" strokeWidth={2.5} dot={{ r: 3, fill: "#8b5cf6" }} />
                </>
              )}
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3 mt-1.5 pt-1.5 border-t border-slate-100 dark:border-zinc-800 text-[11px] text-slate-500 dark:text-slate-400">
        {legend.map((l) => <span key={l.label} className="inline-flex items-center gap-1.5"><span className={l.cls} /> {l.label}</span>)}
      </div>
    </div>
  );
}

export function StatusDonutChart({ title, items, variant = "delivery", currency }: {
  title: string; items: BreakdownItem[]; variant?: "delivery" | "invoice" | "generic"; currency: string;
}) {
  const colorMap = variant === "delivery" ? DELIVERY_COLORS : variant === "invoice" ? INVOICE_COLORS : {};
  const totalCount = items.reduce((s, i) => s + i.count, 0);
  const slices = items.slice(0, 6).map((item, idx) => {
    const pct = totalCount > 0 ? Math.round((item.count / totalCount) * 100) : 0;
    return {
      key: item.key,
      label: item.label,
      value: item.count,
      color: colorMap[item.label] || CHART_PALETTE[idx % CHART_PALETTE.length],
      tooltipValue: `${item.count} (${formatMoney(item.value, currency)})`,
      legendRight: <>{item.count} <span className="text-[10px] font-medium text-slate-400">({pct}%)</span></>,
    };
  });
  return <EntityDonutChart title={title} slices={slices} centerValue={totalCount} centerLabel="Total" />;
}

export function AgingChart({ buckets, currency }: { buckets: AgingBucket[]; currency: string }) {
  const total = buckets.reduce((s, b) => s + b.amount, 0);
  return (
    <div className="space-y-2">
      <ChartHeading
        title="Accounts Receivable Aging"
        subtitle="Live unpaid customer invoice exposure by age"
        className=""
        right={<span className="text-xs font-extrabold tabular-nums text-slate-900 dark:text-white">{formatMoney(total, currency)} open</span>}
      />
      <div className="w-full h-3 rounded-full bg-slate-100 dark:bg-zinc-800 overflow-hidden flex">
        {total > 0 ? (
          buckets.map((b, i) => b.amount > 0 ? <div key={b.key} style={{ width: `${Math.max(3, b.sharePct)}%`, backgroundColor: AGING_COLORS[i] }} title={`${b.label}: ${formatMoney(b.amount, currency)} (${b.count})`} /> : null)
        ) : (
          <div className="w-full h-full bg-emerald-400/40 dark:bg-emerald-700/40" />
        )}
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {buckets.map((b, i) => (
          <div key={b.key} className="rounded-lg border border-slate-200/80 dark:border-zinc-800 bg-slate-50/70 dark:bg-zinc-900/60 p-2">
            <div className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: AGING_COLORS[i] }} />
              <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">{b.label}</span>
            </div>
            <p className="text-sm font-extrabold tabular-nums text-slate-900 dark:text-white mt-1 truncate">{formatCompact(b.amount)}</p>
            <p className="text-[10px] text-slate-500 dark:text-slate-400">{b.count} inv · {b.sharePct.toFixed(0)}%</p>
          </div>
        ))}
      </div>
    </div>
  );
}

export function HorizontalMixBars({ title, subtitle, items, currency, maxItems = 6 }: {
  title: string; subtitle?: string; items: BreakdownItem[]; currency: string; maxItems?: number;
}) {
  const shown = items.slice(0, maxItems);
  const maxVal = Math.max(...shown.map((i) => i.value), 1);
  return (
    <div className="space-y-2">
      <ChartHeading title={title} subtitle={subtitle} className="" />
      {shown.length === 0 ? (
        <div className="py-8 text-center rounded-xl border border-dashed border-slate-200 dark:border-zinc-700 text-xs text-slate-400">
          No data available for this selection.
        </div>
      ) : (
        <div className="space-y-2.5">
          {shown.map((item, idx) => (
            <div key={item.key} className="space-y-1">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-slate-800 dark:text-slate-200 truncate">{item.label}</span>
                <div className="flex items-center gap-2 shrink-0 tabular-nums">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    {item.count} shpmt{item.weight > 0 ? ` · ${item.weight.toFixed(1)}kg` : ""}
                  </span>
                  <span className="font-bold text-slate-900 dark:text-white">{currency} {formatCompact(item.value)}</span>
                </div>
              </div>
              <div className="h-2 rounded-full bg-slate-100 dark:bg-zinc-800 overflow-hidden">
                <div className="h-full rounded-full transition-all duration-500" style={{ width: `${Math.max(4, (item.value / maxVal) * 100)}%`, backgroundColor: CHART_PALETTE[idx % CHART_PALETTE.length] }} />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function VendorBarChart({ items, currency }: { items: BreakdownItem[]; currency: string }) {
  const rows = items.slice(0, 6).map((item, idx) => ({
    key: item.key, label: item.label, value: item.value, fill: CHART_PALETTE[idx % CHART_PALETTE.length],
  }));
  if (rows.length === 0) {
    return <div className="py-10 text-center rounded-xl border border-dashed border-slate-200 dark:border-zinc-700 text-xs text-slate-400">No carrier/vendor shipments in this period.</div>;
  }
  return <EntityBarChart rows={rows} heightClass="h-[195px]" layout="vertical" maxBarSize={22} yWidth={92} seriesName="Revenue" formatValue={(v) => formatMoney(v, currency)} />;
}
