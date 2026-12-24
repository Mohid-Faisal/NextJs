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
  ComposedChart,
  Line,
} from "recharts";
import type { BenchmarkMetric, ChargeComponent } from "@/lib/shipments/shipment360";
import { formatCompact, formatMoney } from "./shipment360Types";

const PALETTE = ["#4f46e5", "#0ea5e9", "#10b981", "#f59e0b", "#8b5cf6", "#ec4899", "#14b8a6"];

export function ShipmentHealthGauge({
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

export function UnitEconomicsChart({
  revenue,
  vendorCost,
  grossProfit,
  discount,
  currency,
}: {
  revenue: number;
  vendorCost: number;
  grossProfit: number;
  discount: number;
  currency: string;
}) {
  const rows = [
    { name: "Billed Rev", amount: revenue, fill: "#4f46e5" },
    { name: "Vendor Cost", amount: vendorCost, fill: "#f97316" },
    {
      name: grossProfit >= 0 ? "Gross Profit" : "Gross Loss",
      amount: Math.abs(grossProfit),
      fill: grossProfit >= 0 ? "#10b981" : "#ef4444",
    },
    ...(discount > 0 ? [{ name: "Discount", amount: discount, fill: "#8b5cf6" }] : []),
  ];

  return (
    <div className="flex flex-col h-full">
      <div className="mb-2">
        <h4 className="text-sm font-bold text-slate-900 dark:text-white">
          Revenue vs Cost vs Margin
        </h4>
        <p className="text-[11px] text-slate-500 dark:text-slate-400">
          Direct unit economics for this shipment
        </p>
      </div>
      <div className="w-full h-[215px]">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
            <CartesianGrid
              strokeDasharray="3 3"
              stroke="#94a3b8"
              strokeOpacity={0.2}
              vertical={false}
            />
            <XAxis
              dataKey="name"
              tick={{ fontSize: 11, fill: "#64748b" }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              tick={{ fontSize: 11, fill: "#64748b" }}
              axisLine={false}
              tickLine={false}
              tickFormatter={(v) => formatCompact(Number(v))}
              width={56}
            />
            <Tooltip
              contentStyle={{
                borderRadius: 10,
                border: "none",
                backgroundColor: "rgba(15,23,42,0.95)",
                color: "#f8fafc",
                fontSize: 12,
              }}
              formatter={(value: unknown) => [
                formatMoney(Number(value || 0), currency),
                "Amount",
              ]}
            />
            <Bar dataKey="amount" radius={[6, 6, 0, 0]} maxBarSize={46}>
              {rows.map((r) => (
                <Cell key={r.name} fill={r.fill} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

export function ChargeBreakdownDonut({
  charges,
  currency,
}: {
  charges: ChargeComponent[];
  currency: string;
}) {
  // Plain object literals satisfy Recharts v3 ChartDataInput[] (string index signature)
  const pieData = charges.map((c) => ({
    key: c.key,
    label: c.label,
    amount: c.amount,
    sharePct: c.sharePct,
  }));
  const total = pieData.reduce((s, c) => s + c.amount, 0);

  if (pieData.length === 0) {
    return (
      <div className="flex flex-col h-full">
        <h4 className="text-sm font-bold text-slate-900 dark:text-white mb-2">
          Charge Composition
        </h4>
        <div className="flex-1 min-h-[140px] flex items-center justify-center rounded-lg border border-dashed border-slate-200 dark:border-zinc-700 text-xs text-slate-400">
          No itemized charges recorded
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full">
      <h4 className="text-sm font-bold text-slate-900 dark:text-white mb-2">
        Charge Composition
      </h4>
      <div className="flex-1 flex items-center gap-2.5">
        <div className="w-28 h-28 shrink-0 relative">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={pieData}
                dataKey="amount"
                nameKey="label"
                innerRadius={34}
                outerRadius={50}
                paddingAngle={2}
                strokeWidth={0}
              >
                {pieData.map((entry, idx) => (
                  <Cell key={entry.key} fill={PALETTE[idx % PALETTE.length]} />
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
                  formatMoney(Number(val || 0), currency),
                  item?.payload?.label || "",
                ]}
              />
            </PieChart>
          </ResponsiveContainer>
          <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
            <span className="text-xs font-black text-slate-900 dark:text-white tabular-nums">
              {formatCompact(total)}
            </span>
            <span className="text-[9px] text-slate-400 uppercase font-semibold">
              {currency}
            </span>
          </div>
        </div>
        <div className="flex-1 min-w-0 space-y-1.5">
          {pieData.slice(0, 5).map((item, idx) => (
            <div key={item.key} className="flex items-center justify-between gap-1.5 text-xs">
              <span className="inline-flex items-center gap-1.5 min-w-0">
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: PALETTE[idx % PALETTE.length] }}
                />
                <span className="truncate text-slate-700 dark:text-slate-300 font-medium">
                  {item.label}
                </span>
              </span>
              <span className="tabular-nums font-bold text-slate-900 dark:text-white shrink-0">
                {item.sharePct.toFixed(0)}%
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function BenchmarkCompareChart({
  currentCost,
  currentRevPerKg,
  lane,
  customer,
  vendor,
  currency,
}: {
  currentCost: number;
  currentRevPerKg: number;
  lane: BenchmarkMetric;
  customer: BenchmarkMetric;
  vendor: BenchmarkMetric;
  currency: string;
}) {
  const rows = [
    { name: "This Shipment", cost: currentCost, revPerKg: currentRevPerKg },
    ...(lane.sampleSize > 0
      ? [{ name: "Lane Avg", cost: lane.avgCost, revPerKg: lane.avgRevPerKg }]
      : []),
    ...(customer.sampleSize > 0
      ? [{ name: "Customer Avg", cost: customer.avgCost, revPerKg: customer.avgRevPerKg }]
      : []),
    ...(vendor.sampleSize > 0
      ? [{ name: "Carrier Avg", cost: vendor.avgCost, revPerKg: vendor.avgRevPerKg }]
      : []),
  ];

  return (
    <div className="flex flex-col h-full">
      <div className="mb-2">
        <h4 className="text-sm font-bold text-slate-900 dark:text-white">
          Peer Rate Benchmarks
        </h4>
        <p className="text-[11px] text-slate-500 dark:text-slate-400">
          Average shipment value vs lane, customer &amp; carrier
        </p>
      </div>
      {rows.length <= 1 ? (
        <div className="flex-1 min-h-[150px] flex items-center justify-center rounded-lg border border-dashed border-slate-200 dark:border-zinc-700 text-xs text-slate-400">
          Not enough peer shipments for comparison yet
        </div>
      ) : (
        <div className="w-full h-[185px]">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={rows} margin={{ top: 6, right: 10, left: 0, bottom: 0 }}>
              <CartesianGrid
                strokeDasharray="3 3"
                stroke="#94a3b8"
                strokeOpacity={0.2}
                vertical={false}
              />
              <XAxis
                dataKey="name"
                tick={{ fontSize: 10, fill: "#64748b" }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                tick={{ fontSize: 10, fill: "#64748b" }}
                axisLine={false}
                tickLine={false}
                tickFormatter={(v) => formatCompact(Number(v))}
                width={50}
              />
              <Tooltip
                contentStyle={{
                  borderRadius: 10,
                  border: "none",
                  backgroundColor: "rgba(15,23,42,0.95)",
                  color: "#f8fafc",
                  fontSize: 11,
                }}
                formatter={(val: unknown, name: unknown) => [
                  formatMoney(Number(val || 0), currency),
                  String(name),
                ]}
              />
              <Bar dataKey="cost" name="Shipment Value" radius={[5, 5, 0, 0]} maxBarSize={36}>
                {rows.map((r, i) => (
                  <Cell
                    key={r.name}
                    fill={i === 0 ? "#4f46e5" : PALETTE[(i + 1) % PALETTE.length]}
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}

export function LaneTrendChart({
  data,
  destinationName,
  currency,
}: {
  data: Array<{
    key: string;
    label: string;
    revenue: number;
    profit: number;
    shipments: number;
    avgRevPerKg: number;
  }>;
  destinationName: string;
  currency: string;
}) {
  if (data.length === 0) {
    return (
      <div className="flex flex-col h-full">
        <h4 className="text-sm font-bold text-slate-900 dark:text-white mb-2">
          {destinationName} Corridor Trend
        </h4>
        <div className="flex-1 min-h-[180px] flex items-center justify-center rounded-lg border border-dashed border-slate-200 dark:border-zinc-700 text-xs text-slate-400">
          No historical corridor activity yet
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full">
      <div className="mb-2">
        <h4 className="text-sm font-bold text-slate-900 dark:text-white">
          {destinationName} Corridor Trend
        </h4>
        <p className="text-[11px] text-slate-500 dark:text-slate-400">
          Monthly billed revenue &amp; shipment count on this lane
        </p>
      </div>
      <div className="w-full h-[205px]">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data} margin={{ top: 6, right: 12, left: 0, bottom: 0 }}>
            <CartesianGrid
              strokeDasharray="3 3"
              stroke="#94a3b8"
              strokeOpacity={0.2}
              vertical={false}
            />
            <XAxis
              dataKey="label"
              tick={{ fontSize: 10, fill: "#64748b" }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              yAxisId="left"
              tick={{ fontSize: 10, fill: "#64748b" }}
              axisLine={false}
              tickLine={false}
              tickFormatter={(v) => formatCompact(Number(v))}
              width={50}
            />
            <YAxis
              yAxisId="right"
              orientation="right"
              tick={{ fontSize: 10, fill: "#64748b" }}
              axisLine={false}
              tickLine={false}
              allowDecimals={false}
              width={32}
            />
            <Tooltip
              contentStyle={{
                borderRadius: 10,
                border: "none",
                backgroundColor: "rgba(15,23,42,0.95)",
                color: "#f8fafc",
                fontSize: 11,
              }}
              formatter={(val: unknown, name: unknown) => [
                String(name) === "Shipments"
                  ? `${Number(val || 0)} shipments`
                  : formatMoney(Number(val || 0), currency),
                String(name),
              ]}
            />
            <Bar
              yAxisId="left"
              dataKey="revenue"
              name="Corridor Revenue"
              fill="#0ea5e9"
              radius={[4, 4, 0, 0]}
              maxBarSize={26}
            />
            <Line
              yAxisId="right"
              type="monotone"
              dataKey="shipments"
              name="Shipments"
              stroke="#4f46e5"
              strokeWidth={2.5}
              dot={{ r: 3, fill: "#4f46e5" }}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
