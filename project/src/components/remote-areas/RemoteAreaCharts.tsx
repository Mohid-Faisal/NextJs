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

export function CarrierDistributionChart({
  carriers,
}: {
  carriers: RemoteAreaCarrierStat[];
}) {
  const data = carriers.slice(0, 8).map((c) => ({
    company: c.company,
    count: c.count,
    sharePct: c.sharePct,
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
          <BarChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} vertical={false} />
            <XAxis dataKey="company" tick={{ fontSize: 11, fill: "#64748b" }} axisLine={false} tickLine={false} />
            <YAxis tick={{ fontSize: 10, fill: "#64748b" }} axisLine={false} tickLine={false} width={52} />
            <Tooltip
              contentStyle={{
                borderRadius: 10,
                border: "none",
                backgroundColor: "rgba(15,23,42,0.95)",
                color: "#f8fafc",
                fontSize: 12,
              }}
              formatter={(value: unknown) => [formatNumber(Number(value || 0)), "Entries"]}
            />
            <Bar dataKey="count" radius={[6, 6, 0, 0]} maxBarSize={42}>
              {data.map((entry, idx) => (
                <Cell key={entry.company} fill={PALETTE[idx % PALETTE.length]} />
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
  const data = countries.slice(0, 8).map((c) => ({
    country: c.country,
    count: c.count,
    sharePct: c.sharePct,
  }));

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
          <BarChart data={data} layout="vertical" margin={{ top: 4, right: 16, left: 4, bottom: 4 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} horizontal={false} />
            <XAxis type="number" tick={{ fontSize: 10, fill: "#64748b" }} axisLine={false} tickLine={false} />
            <YAxis type="category" dataKey="country" tick={{ fontSize: 10, fill: "#475569" }} width={96} axisLine={false} tickLine={false} />
            <Tooltip
              contentStyle={{
                borderRadius: 10,
                border: "none",
                backgroundColor: "rgba(15,23,42,0.95)",
                color: "#f8fafc",
                fontSize: 12,
              }}
              formatter={(value: unknown) => [formatNumber(Number(value || 0)), "Entries"]}
            />
            <Bar dataKey="count" radius={[0, 6, 6, 0]} maxBarSize={20}>
              {data.map((entry, idx) => (
                <Cell key={entry.country} fill={PALETTE[idx % PALETTE.length]} />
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
                  borderRadius: 10,
                  border: "none",
                  backgroundColor: "rgba(15,23,42,0.95)",
                  color: "#f8fafc",
                  fontSize: 11,
                }}
                formatter={(val: unknown, _n: unknown, item: any) => [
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
