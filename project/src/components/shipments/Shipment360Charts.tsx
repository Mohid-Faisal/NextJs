"use client";

import React from "react";
import { Bar, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { BenchmarkMetric, ChargeComponent } from "@/lib/shipments/shipment360";
import {
  CHART_AXIS_TICK_SM, CHART_GRID_PROPS, CHART_PALETTE, CHART_TOOLTIP_STYLE,
  ChartEmptyBox, ChartHeading, EntityBarChart, EntityDonutChart, HealthScoreGauge,
} from "@/components/shared/entity360/charts";
import { formatCompact, formatMoney } from "./shipment360Types";

export { HealthScoreGauge as ShipmentHealthGauge };

export function UnitEconomicsChart({ revenue, vendorCost, grossProfit, discount, currency }: {
  revenue: number; vendorCost: number; grossProfit: number; discount: number; currency: string;
}) {
  const rows = [
    { key: "rev", label: "Billed Rev", value: revenue, fill: "#4f46e5" },
    { key: "cost", label: "Vendor Cost", value: vendorCost, fill: "#f97316" },
    { key: "gp", label: grossProfit >= 0 ? "Gross Profit" : "Gross Loss", value: Math.abs(grossProfit), fill: grossProfit >= 0 ? "#10b981" : "#ef4444" },
    ...(discount > 0 ? [{ key: "disc", label: "Discount", value: discount, fill: "#8b5cf6" }] : []),
  ];
  return (
    <div className="flex flex-col h-full">
      <ChartHeading title="Revenue vs Cost vs Margin" subtitle="Direct unit economics for this shipment" />
      <EntityBarChart rows={rows} heightClass="h-[215px]" maxBarSize={46} yWidth={56} seriesName="Amount" formatValue={(v) => formatMoney(v, currency)} />
    </div>
  );
}

export function ChargeBreakdownDonut({ charges, currency }: { charges: ChargeComponent[]; currency: string }) {
  const total = charges.reduce((s, c) => s + c.amount, 0);
  const slices = charges.map((c, idx) => ({
    key: c.key,
    label: c.label,
    value: c.amount,
    color: CHART_PALETTE[idx % CHART_PALETTE.length],
    tooltipValue: formatMoney(c.amount, currency),
    legendRight: `${c.sharePct.toFixed(0)}%`,
  }));
  return (
    <EntityDonutChart
      title="Charge Composition"
      slices={slices}
      centerValue={formatCompact(total)}
      centerLabel={currency}
      centerValueClassName="text-xs font-black"
      emptyText="No itemized charges recorded"
      emptyMinHeightClass="min-h-[140px]"
      innerRadius={34}
      outerRadius={50}
    />
  );
}

export function BenchmarkCompareChart({ currentCost, lane, customer, vendor, currency }: {
  currentCost: number; currentRevPerKg: number; lane: BenchmarkMetric;
  customer: BenchmarkMetric; vendor: BenchmarkMetric; currency: string;
}) {
  const items = [
    { label: "This Shipment", value: currentCost },
    ...(lane.sampleSize > 0 ? [{ label: "Lane Avg", value: lane.avgCost }] : []),
    ...(customer.sampleSize > 0 ? [{ label: "Customer Avg", value: customer.avgCost }] : []),
    ...(vendor.sampleSize > 0 ? [{ label: "Carrier Avg", value: vendor.avgCost }] : []),
  ].map((r, i) => ({ key: r.label, ...r, fill: i === 0 ? "#4f46e5" : CHART_PALETTE[(i + 1) % CHART_PALETTE.length] }));

  return (
    <div className="flex flex-col h-full">
      <ChartHeading title="Peer Rate Benchmarks" subtitle="Average shipment value vs lane, customer & carrier" />
      {items.length <= 1 ? (
        <ChartEmptyBox text="Not enough peer shipments for comparison yet" minHeightClass="min-h-[150px]" />
      ) : (
        <EntityBarChart rows={items} heightClass="h-[185px]" maxBarSize={36} yWidth={50} smallTicks seriesName="Shipment Value" formatValue={(v) => formatMoney(v, currency)} />
      )}
    </div>
  );
}

export function LaneTrendChart({ data, destinationName, currency }: {
  data: Array<{ key: string; label: string; revenue: number; profit: number; shipments: number; avgRevPerKg: number }>;
  destinationName: string; currency: string;
}) {
  return (
    <div className="flex flex-col h-full">
      <ChartHeading
        title={`${destinationName} Corridor Trend`}
        subtitle={data.length > 0 ? "Monthly billed revenue & shipment count on this lane" : undefined}
      />
      {data.length === 0 ? (
        <ChartEmptyBox text="No historical corridor activity yet" minHeightClass="min-h-[180px]" />
      ) : (
        <div className="w-full h-[205px]">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={data} margin={{ top: 6, right: 12, left: 0, bottom: 0 }}>
              <CartesianGrid {...CHART_GRID_PROPS} />
              <XAxis dataKey="label" tick={CHART_AXIS_TICK_SM} axisLine={false} tickLine={false} />
              <YAxis yAxisId="left" tick={CHART_AXIS_TICK_SM} axisLine={false} tickLine={false} tickFormatter={(v) => formatCompact(Number(v))} width={50} />
              <YAxis yAxisId="right" orientation="right" tick={CHART_AXIS_TICK_SM} axisLine={false} tickLine={false} allowDecimals={false} width={32} />
              <Tooltip
                contentStyle={{ ...CHART_TOOLTIP_STYLE, border: "none", fontSize: 11 }}
                formatter={(val: unknown, name: unknown) => [
                  String(name) === "Shipments" ? `${Number(val || 0)} shipments` : formatMoney(Number(val || 0), currency),
                  String(name),
                ]}
              />
              <Bar yAxisId="left" dataKey="revenue" name="Corridor Revenue" fill="#0ea5e9" radius={[4, 4, 0, 0]} maxBarSize={26} />
              <Line yAxisId="right" type="monotone" dataKey="shipments" name="Shipments" stroke="#4f46e5" strokeWidth={2.5} dot={{ r: 3, fill: "#4f46e5" }} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}
