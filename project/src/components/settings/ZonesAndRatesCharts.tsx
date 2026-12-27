"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatExactNumber } from "@/lib/rates/zonesAndRatesUtils";
import type { ZoneServiceStat } from "./zonesAndRatesTypes";

const COLORS = [
  "#0057FF",
  "#10B981",
  "#6366F1",
  "#F59E0B",
  "#EC4899",
  "#06B6D4",
  "#8B5CF6",
  "#EF4444",
];

function EmptyChart({ message }: { message: string }) {
  return (
    <div className="h-[220px] flex items-center justify-center text-xs text-muted-foreground">
      {message}
    </div>
  );
}

export function ZoneCoverageChart({ services }: { services: ZoneServiceStat[] }) {
  const chartData = services
    .filter((s) => s.count > 0)
    .sort((a, b) => b.countries - a.countries)
    .slice(0, 8)
    .map((s, i) => ({
      name: s.displayName.length > 16 ? `${s.displayName.slice(0, 15)}…` : s.displayName,
      fullName: s.displayName,
      countries: s.countries,
      zones: s.zones,
      mappings: s.count,
      fill: COLORS[i % COLORS.length],
    }));

  const maxLabelLen = chartData.reduce((max, item) => Math.max(max, item.name.length), 0);
  const yAxisWidth = Math.min(96, Math.max(46, Math.round(maxLabelLen * 6.2 + 8)));

  return (
    <Card className="py-0 gap-0 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs">
      <CardHeader className="px-4 pt-3.5 pb-1">
        <CardTitle className="text-xs font-bold text-slate-900 dark:text-white">
          Zone Coverage by Service
        </CardTitle>
        <p className="text-[11px] text-muted-foreground">
          Countries mapped per configured shipping service
        </p>
      </CardHeader>
      <CardContent className="pl-2 pr-3 pb-3 pt-1">
        {chartData.length === 0 ? (
          <EmptyChart message="Upload a zone Excel sheet to visualize coverage." />
        ) : (
          <div className="h-[220px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} layout="vertical" margin={{ top: 4, right: 12, left: 0, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="currentColor" className="opacity-10" horizontal={false} />
                <XAxis
                  type="number"
                  tick={{ fontSize: 10, fill: "#64748b" }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={yAxisWidth}
                  tick={{ fontSize: 10, fill: "#475569" }}
                  tickMargin={6}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  formatter={(value: unknown) => [formatExactNumber(Number(value ?? 0)), "Countries"]}
                  contentStyle={{ fontSize: "11px", borderRadius: "10px", border: "1px solid #e2e8f0" }}
                />
                <Bar dataKey="countries" radius={[0, 6, 6, 0]} maxBarSize={20}>
                  {chartData.map((entry, i) => (
                    <Cell key={entry.fullName || i} fill={entry.fill} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export function VendorRateDepthChart({
  vendors,
}: {
  vendors: Array<{ vendor: string; entries: number; lists: number; sharePct: number }>;
}) {
  const chartData = vendors.slice(0, 8).map((v) => ({
    name: v.vendor.length > 14 ? `${v.vendor.slice(0, 13)}…` : v.vendor,
    fullVendor: v.vendor,
    entries: v.entries,
    lists: v.lists,
  }));

  return (
    <Card className="py-0 gap-0 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs">
      <CardHeader className="px-4 pt-3.5 pb-1">
        <CardTitle className="text-xs font-bold text-slate-900 dark:text-white">
          Rate Catalog Depth by Vendor
        </CardTitle>
        <p className="text-[11px] text-muted-foreground">
          Total pricing rows uploaded per vendor partner
        </p>
      </CardHeader>
      <CardContent className="px-2 pb-3 pt-1">
        {chartData.length === 0 ? (
          <EmptyChart message="Upload a vendor rate list to compare catalog depth." />
        ) : (
          <div className="h-[220px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="currentColor" className="opacity-10" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 10, fill: "#64748b" }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 10, fill: "#64748b" }} axisLine={false} tickLine={false} width={44} />
                <Tooltip
                  formatter={(value: unknown) => [formatExactNumber(Number(value ?? 0)), "Rate Rows"]}
                  contentStyle={{ fontSize: "11px", borderRadius: "10px", border: "1px solid #e2e8f0" }}
                />
                <Bar dataKey="entries" fill="#6366F1" radius={[6, 6, 0, 0]} maxBarSize={32} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export function DocTypeDonutChart({
  items,
}: {
  items: Array<{ key: string; label: string; count: number }>;
}) {
  const total = items.reduce((sum, item) => sum + item.count, 0);
  // Plain objects with string index signature for Recharts v3 compatibility
  const chartData: Array<Record<string, string | number>> = items.slice(0, 6).map((item, i) => ({
    key: item.key,
    label: item.label,
    count: item.count,
    fill: COLORS[i % COLORS.length],
  }));

  return (
    <Card className="py-0 gap-0 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs">
      <CardHeader className="px-4 pt-3.5 pb-1">
        <CardTitle className="text-xs font-bold text-slate-900 dark:text-white">
          Rate Distribution by Doc Type
        </CardTitle>
        <p className="text-[11px] text-muted-foreground">
          Share of pricing rows across parcel categories
        </p>
      </CardHeader>
      <CardContent className="px-4 pb-3 pt-1">
        {chartData.length === 0 ? (
          <EmptyChart message="No rate entries yet." />
        ) : (
          <div className="flex flex-col sm:flex-row items-center gap-3 h-[220px]">
            <div className="w-[155px] h-[155px] shrink-0">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={chartData}
                    dataKey="count"
                    nameKey="label"
                    innerRadius={42}
                    outerRadius={68}
                    paddingAngle={2}
                  >
                    {chartData.map((entry, i) => (
                      <Cell key={String(entry.key ?? i)} fill={String(entry.fill)} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(value: unknown) => [formatExactNumber(Number(value ?? 0)), "Rows"]}
                    contentStyle={{ fontSize: "11px", borderRadius: "10px", border: "1px solid #e2e8f0" }}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="flex-1 w-full space-y-1.5 overflow-y-auto max-h-[190px]">
              {items.slice(0, 6).map((item, i) => {
                const pct = total > 0 ? Math.round((item.count / total) * 1000) / 10 : 0;
                return (
                  <div key={item.key} className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="inline-flex items-center gap-1.5 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: COLORS[i % COLORS.length] }}
                      />
                      <span className="truncate font-medium text-slate-700 dark:text-slate-200">
                        {item.label}
                      </span>
                    </span>
                    <span className="tabular-nums font-semibold text-slate-900 dark:text-white shrink-0">
                      {formatExactNumber(item.count)}{" "}
                      <span className="text-muted-foreground font-normal">({pct}%)</span>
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
