"use client";

import React from "react";
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatCompact } from "./utils";

export { HealthScoreGauge } from "@/components/ui/radial-gauge";

export const CHART_PALETTE = ["#4f46e5", "#0ea5e9", "#10b981", "#f59e0b", "#8b5cf6", "#ec4899", "#14b8a6", "#f97316"];

export const DELIVERY_COLORS: Record<string, string> = {
  Delivered: "#10b981", "In Transit": "#3b82f6", "Out for Delivery": "#6366f1",
  "Arrived at Destination": "#14b8a6", Pending: "#f59e0b", Processed: "#0ea5e9",
  "On Hold": "#f97316", Returned: "#ec4899", Cancelled: "#94a3b8", LOST: "#ef4444", Failed: "#ef4444",
};

export const INVOICE_COLORS: Record<string, string> = {
  Paid: "#10b981", Partial: "#3b82f6", Unpaid: "#f59e0b", Pending: "#f59e0b", Overdue: "#ef4444", Cancelled: "#94a3b8",
};

export const CHART_GRID_PROPS = { strokeDasharray: "3 3", stroke: "#94a3b8", strokeOpacity: 0.2, vertical: false } as const;
export const CHART_AXIS_TICK = { fontSize: 11, fill: "#64748b" } as const;
export const CHART_AXIS_TICK_SM = { fontSize: 10, fill: "#64748b" } as const;
export const CHART_TOOLTIP_STYLE: React.CSSProperties = {
  borderRadius: 10, border: "1px solid rgba(148,163,184,0.25)", backgroundColor: "rgba(15,23,42,0.95)", color: "#f8fafc", fontSize: 12,
};

export function ChartEmptyBox({ text, minHeightClass = "min-h-[160px]" }: { text: string; minHeightClass?: string }) {
  return (
    <div className={`flex-1 ${minHeightClass} flex items-center justify-center rounded-xl border border-dashed border-slate-200 dark:border-zinc-700 text-xs text-slate-400`}>
      {text}
    </div>
  );
}

export function ChartHeading({ title, subtitle, right, className = "mb-2" }: { title: string; subtitle?: string; right?: React.ReactNode; className?: string }) {
  return (
    <div className={`flex items-center justify-between gap-2 flex-wrap ${className}`}>
      <div>
        <h4 className="text-sm font-bold text-slate-900 dark:text-white">{title}</h4>
        {subtitle && <p className="text-[11px] text-slate-500 dark:text-slate-400">{subtitle}</p>}
      </div>
      {right}
    </div>
  );
}

export interface EntityDonutSlice {
  key: string; label: string; value: number; color: string; legendRight: React.ReactNode; tooltipValue: string;
}

export function EntityDonutChart({
  title, slices, centerValue, centerLabel, centerValueClassName = "text-base font-extrabold",
  emptyText = "No records yet", emptyMinHeightClass = "min-h-[160px]", innerRadius = 36, outerRadius = 54, maxLegend = 5,
}: {
  title: string; slices: EntityDonutSlice[]; centerValue: React.ReactNode; centerLabel: React.ReactNode;
  centerValueClassName?: string; emptyText?: string; emptyMinHeightClass?: string;
  innerRadius?: number; outerRadius?: number; maxLegend?: number;
}) {
  if (slices.length === 0) {
    return (
      <div className="flex flex-col h-full">
        <ChartHeading title={title} />
        <ChartEmptyBox text={emptyText} minHeightClass={emptyMinHeightClass} />
      </div>
    );
  }
  const tooltipLookup = new Map(slices.map((s) => [s.label, s.tooltipValue]));
  const pieData = slices.map((s) => ({ key: s.key, label: s.label, value: s.value, color: s.color }));

  return (
    <div className="flex flex-col h-full">
      <ChartHeading title={title} />
      <div className="flex-1 flex items-center gap-2.5">
        <div className="w-28 h-28 shrink-0 relative">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie data={pieData} dataKey="value" nameKey="label" innerRadius={innerRadius} outerRadius={outerRadius} paddingAngle={2} strokeWidth={0}>
                {pieData.map((e) => <Cell key={e.key} fill={e.color} />)}
              </Pie>
              <Tooltip
                contentStyle={{ ...CHART_TOOLTIP_STYLE, border: "none", fontSize: 11 }}
                formatter={(val: unknown, name: unknown) => [tooltipLookup.get(String(name ?? "")) ?? String(val ?? 0), String(name ?? "")]}
              />
            </PieChart>
          </ResponsiveContainer>
          <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
            <span className={`${centerValueClassName} text-slate-900 dark:text-white tabular-nums leading-none`}>{centerValue}</span>
            <span className="text-[9px] text-slate-400 uppercase font-semibold mt-0.5">{centerLabel}</span>
          </div>
        </div>
        <div className="flex-1 min-w-0 space-y-1.5">
          {slices.slice(0, maxLegend).map((s) => (
            <div key={s.key} className="flex items-center justify-between gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 min-w-0">
                <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: s.color }} />
                <span className="truncate text-slate-700 dark:text-slate-300 font-medium">{s.label}</span>
              </span>
              <span className="tabular-nums font-bold text-slate-900 dark:text-white shrink-0">{s.legendRight}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function EntityBarChart({
  rows, heightClass, layout = "horizontal", maxBarSize = 36, yWidth = 54, smallTicks = false,
  seriesName = "Amount", formatValue,
}: {
  rows: Array<{ key: string; label: string; value: number; fill: string }>;
  heightClass: string; layout?: "horizontal" | "vertical"; maxBarSize?: number;
  yWidth?: number; smallTicks?: boolean; seriesName?: string; formatValue: (v: number) => string;
}) {
  const tick = smallTicks ? CHART_AXIS_TICK_SM : CHART_AXIS_TICK;
  const isVertical = layout === "vertical";
  return (
    <div className={`w-full ${heightClass}`}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={rows} layout={layout} margin={isVertical ? { top: 4, right: 16, left: 4, bottom: 4 } : { top: 8, right: 12, left: 0, bottom: 0 }}>
          <CartesianGrid {...CHART_GRID_PROPS} vertical={isVertical} horizontal={!isVertical} />
          {isVertical ? (
            <>
              <XAxis type="number" tick={CHART_AXIS_TICK_SM} tickFormatter={(v) => formatCompact(Number(v))} axisLine={false} tickLine={false} />
              <YAxis type="category" dataKey="label" tick={{ fontSize: 11, fill: "#475569" }} width={yWidth} axisLine={false} tickLine={false} />
            </>
          ) : (
            <>
              <XAxis dataKey="label" tick={tick} axisLine={false} tickLine={false} />
              <YAxis tick={tick} axisLine={false} tickLine={false} tickFormatter={(v) => formatCompact(Number(v))} width={yWidth} />
            </>
          )}
          <Tooltip
            contentStyle={{ ...CHART_TOOLTIP_STYLE, border: "none", fontSize: smallTicks ? 11 : 12 }}
            formatter={(val: unknown) => [formatValue(Number(val || 0)), seriesName]}
          />
          <Bar dataKey="value" name={seriesName} radius={isVertical ? [0, 6, 6, 0] : [6, 6, 0, 0]} maxBarSize={maxBarSize}>
            {rows.map((r) => <Cell key={r.key} fill={r.fill} />)}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
