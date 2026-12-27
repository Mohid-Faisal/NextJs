"use client";

import React from "react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Cell,
  PieChart,
  Pie,
} from "recharts";
import type { RemoteAreaCarrierStat } from "./remoteAreaTypes";
import { formatNumber } from "./remoteAreaTypes";

const PALETTE = ["#4f46e5", "#0ea5e9", "#10b981", "#f59e0b", "#8b5cf6", "#ec4899", "#14b8a6", "#f97316"];

function formatCompactTick(value: number): string {
  if (!Number.isFinite(value)) return "0";
  if (Math.abs(value) >= 1000) {
    const k = value / 1000;
    return `${Number.isInteger(k) ? k : k.toFixed(1)}k`;
  }
  return String(value);
}

function truncateLabel(value: string, maxLen: number): string {
  const trimmed = String(value ?? "").trim();
  if (trimmed.length <= maxLen) return trimmed;
  return `${trimmed.slice(0, maxLen - 1).trimEnd()}…`;
}

function CarrierTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: Array<{
    payload?: {
      company: string;
      count: number;
      sharePct: number;
      countries: number;
      postalRules: number;
      cityRules: number;
      color: string;
    };
  }>;
}) {
  if (!active || !payload || payload.length === 0) return null;
  const item = payload[0]?.payload;
  if (!item) return null;

  return (
    <div className="rounded-lg border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-2 shadow-lg text-xs text-slate-900 dark:text-slate-100 min-w-[180px]">
      <div className="flex items-center gap-2 font-bold mb-1.5">
        <span
          className="w-2.5 h-2.5 rounded-full shrink-0"
          style={{ backgroundColor: item.color }}
        />
        <span className="break-words">{item.company}</span>
      </div>
      <div className="space-y-1 text-[11px]">
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-500 dark:text-slate-400">Rules</span>
          <span className="font-bold tabular-nums">
            {formatNumber(item.count)} ({item.sharePct}%)
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-500 dark:text-slate-400">Countries</span>
          <span className="font-semibold tabular-nums">{formatNumber(item.countries)}</span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-500 dark:text-slate-400">Postal</span>
          <span className="font-semibold tabular-nums">{formatNumber(item.postalRules)}</span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-500 dark:text-slate-400">City</span>
          <span className="font-semibold tabular-nums">{formatNumber(item.cityRules)}</span>
        </div>
      </div>
    </div>
  );
}

function CountryTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: Array<{
    payload?: {
      country: string;
      count: number;
      sharePct: number;
      color: string;
    };
  }>;
}) {
  if (!active || !payload || payload.length === 0) return null;
  const item = payload[0]?.payload;
  if (!item) return null;

  return (
    <div className="rounded-lg border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-2 shadow-lg text-xs text-slate-900 dark:text-slate-100">
      <div className="flex items-center gap-2 font-bold mb-1">
        <span
          className="w-2.5 h-2.5 rounded-full shrink-0"
          style={{ backgroundColor: item.color }}
        />
        <span>{item.country}</span>
      </div>
      <div className="flex items-center justify-between gap-4 text-[11px]">
        <span className="text-slate-500 dark:text-slate-400">Entries</span>
        <span className="font-bold tabular-nums">
          {formatNumber(item.count)} ({item.sharePct}%)
        </span>
      </div>
    </div>
  );
}

export function CarrierDistributionChart({
  carriers,
}: {
  carriers: RemoteAreaCarrierStat[];
}) {
  const data = carriers.slice(0, 8).map((c, idx) => ({
    company: c.company,
    shortName: truncateLabel(c.company, 12),
    count: c.count,
    sharePct: c.sharePct,
    countries: c.countries,
    postalRules: c.postalRules,
    cityRules: c.cityRules,
    color: PALETTE[idx % PALETTE.length],
  }));

  if (data.length === 0) {
    return (
      <div className="flex flex-col h-full">
        <h4 className="text-sm font-bold text-slate-900 dark:text-white mb-2">
          Entries by Carrier
        </h4>
        <div className="flex-1 min-h-[190px] flex items-center justify-center rounded-lg border border-dashed border-slate-200 dark:border-zinc-700 text-xs text-slate-400">
          No carrier rules uploaded yet
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full">
      <div className="mb-2">
        <h4 className="text-sm font-bold text-slate-900 dark:text-white">
          Entries by Carrier
        </h4>
        <p className="text-[11px] text-slate-500">
          Total remote area rules indexed per carrier
        </p>
      </div>
      <div className="w-full h-[210px]">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 8, right: 8, left: -6, bottom: 2 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} vertical={false} />
            <XAxis
              dataKey="shortName"
              interval={0}
              tick={{ fontSize: 10, fill: "#475569" }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              tick={{ fontSize: 10, fill: "#64748b" }}
              tickFormatter={formatCompactTick}
              axisLine={false}
              tickLine={false}
              width={42}
            />
            <Tooltip
              cursor={{ fill: "rgba(99, 102, 241, 0.08)" }}
              content={<CarrierTooltip />}
            />
            <Bar dataKey="count" radius={[6, 6, 0, 0]} maxBarSize={44}>
              {data.map((entry) => (
                <Cell key={entry.company} fill={entry.color} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

export function TopCountriesChart({
  countries,
}: {
  countries: Array<{ country: string; count: number; sharePct: number }>;
}) {
  const data = countries.slice(0, 8).map((c, idx) => ({
    country: c.country,
    shortCountry: truncateLabel(c.country, 14),
    count: c.count,
    sharePct: c.sharePct,
    color: PALETTE[idx % PALETTE.length],
  }));

  const maxLabelLen = data.reduce((max, item) => Math.max(max, item.shortCountry.length), 0);
  const yAxisWidth = Math.min(86, Math.max(46, Math.round(maxLabelLen * 5.7 + 6)));

  if (data.length === 0) {
    return (
      <div className="flex flex-col h-full">
        <h4 className="text-sm font-bold text-slate-900 dark:text-white mb-2">
          Top Covered Countries
        </h4>
        <div className="flex-1 min-h-[190px] flex items-center justify-center rounded-lg border border-dashed border-slate-200 dark:border-zinc-700 text-xs text-slate-400">
          No country data available
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full">
      <div className="mb-2">
        <h4 className="text-sm font-bold text-slate-900 dark:text-white">
          Top Covered Countries
        </h4>
        <p className="text-[11px] text-slate-500">
          Countries with the highest number of remote-area entries
        </p>
      </div>
      <div className="w-full h-[210px]">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} layout="vertical" margin={{ top: 4, right: 10, left: -4, bottom: 2 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} horizontal={false} />
            <XAxis
              type="number"
              tick={{ fontSize: 10, fill: "#64748b" }}
              tickFormatter={formatCompactTick}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              type="category"
              dataKey="shortCountry"
              tick={{ fontSize: 10, fill: "#475569" }}
              tickMargin={5}
              width={yAxisWidth}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip
              cursor={{ fill: "rgba(99, 102, 241, 0.08)" }}
              content={<CountryTooltip />}
            />
            <Bar dataKey="count" radius={[0, 6, 6, 0]} maxBarSize={20}>
              {data.map((entry) => (
                <Cell key={entry.country} fill={entry.color} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

export function EntryTypeDonut({
  entryTypes,
}: {
  entryTypes: Array<{ key: string; label: string; count: number }>;
}) {
  // Plain object literals satisfy Recharts v3 ChartDataInput[]
  const pieData = entryTypes.map((e) => ({
    key: e.key,
    label: e.label,
    count: e.count,
  }));
  const total = pieData.reduce((s, e) => s + e.count, 0);

  if (pieData.length === 0) {
    return (
      <div className="flex flex-col h-full">
        <h4 className="text-sm font-bold text-slate-900 dark:text-white mb-2">
          Rule Composition
        </h4>
        <div className="flex-1 min-h-[160px] flex items-center justify-center rounded-lg border border-dashed border-slate-200 dark:border-zinc-700 text-xs text-slate-400">
          No rules yet
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full">
      <div className="mb-2">
        <h4 className="text-sm font-bold text-slate-900 dark:text-white">
          Rule Composition
        </h4>
        <p className="text-[11px] text-slate-500">
          Postal code ranges vs city-name rules
        </p>
      </div>
      <div className="flex-1 flex items-center gap-3">
        <div className="w-32 h-32 shrink-0 relative">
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
                  <Cell key={entry.key} fill={idx === 0 ? "#4f46e5" : "#10b981"} />
                ))}
              </Pie>
              <Tooltip
                contentStyle={{
                  borderRadius: 8,
                  border: "1px solid #e2e8f0",
                  backgroundColor: "#ffffff",
                  color: "#0f172a",
                  fontSize: 11,
                }}
                labelStyle={{ color: "#0f172a", fontWeight: 600 }}
                itemStyle={{ color: "#334155" }}
                formatter={(val: unknown, _n: unknown, item: { payload?: { label?: string } }) => [
                  formatNumber(Number(val || 0)),
                  item?.payload?.label || "",
                ]}
              />
            </PieChart>
          </ResponsiveContainer>
          <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
            <span className="text-xs font-black text-slate-900 dark:text-white tabular-nums">
              {formatNumber(total)}
            </span>
            <span className="text-[9px] text-slate-400 uppercase font-semibold">Rules</span>
          </div>
        </div>
        <div className="flex-1 min-w-0 space-y-2">
          {pieData.map((item, idx) => {
            const pct = total > 0 ? Math.round((item.count / total) * 100) : 0;
            return (
              <div key={item.key} className="space-y-0.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: idx === 0 ? "#4f46e5" : "#10b981" }}
                    />
                    <span className="truncate font-semibold text-slate-700 dark:text-slate-300">
                      {item.label}
                    </span>
                  </span>
                  <span className="font-bold tabular-nums shrink-0">{pct}%</span>
                </div>
                <p className="text-[11px] text-slate-500 pl-4 tabular-nums">
                  {formatNumber(item.count)} entries
                </p>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
