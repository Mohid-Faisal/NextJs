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
} from "@/components/charts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatExactNumber } from "@/lib/settings/servicesStatusesUtils";

const PALETTE = [
  "#0057FF",
  "#10B981",
  "#6366F1",
  "#F59E0B",
  "#EC4899",
  "#06B6D4",
  "#8B5CF6",
  "#EF4444",
];

function EmptyState({ text }: { text: string }) {
  return (
    <div className="h-[210px] flex items-center justify-center text-xs text-muted-foreground">
      {text}
    </div>
  );
}

export function ShipmentsByStatusChart({
  data,
}: {
  data: Array<{ name: string; count: number; color: string }>;
}) {
  const rows = [...data]
    .sort((a, b) => b.count - a.count)
    .slice(0, 10)
    .map((d) => ({
      name: d.name.length > 16 ? `${d.name.slice(0, 15)}…` : d.name,
      count: d.count,
      color: d.color || "#4F46E5",
    }));

  return (
    <Card className="py-0 gap-0 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs">
      <CardHeader className="px-4 pt-3 pb-1">
        <CardTitle className="text-xs font-bold text-slate-900 dark:text-white">
          Shipments by Status
        </CardTitle>
        <p className="text-[11px] text-muted-foreground">
          Live volume across configured delivery statuses
        </p>
      </CardHeader>
      <CardContent className="px-2 pb-3 pt-1">
        {rows.length === 0 ? (
          <EmptyState text="Add delivery statuses to see shipment distribution." />
        ) : (
          <div className="h-[210px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={rows} layout="vertical" margin={{ top: 4, right: 16, left: 4, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="currentColor" className="opacity-10" horizontal={false} />
                <XAxis type="number" tick={{ fontSize: 10 }} axisLine={false} tickLine={false} />
                <YAxis type="category" dataKey="name" width={104} tick={{ fontSize: 10 }} axisLine={false} tickLine={false} />
                <Tooltip
                  formatter={(v: number | string) => [formatExactNumber(v), "Shipments"]}
                  contentStyle={{ fontSize: "11px", borderRadius: "10px", border: "1px solid #e2e8f0" }}
                />
                <Bar dataKey="count" radius={[0, 6, 6, 0]} maxBarSize={18}>
                  {rows.map((r, i) => (
                    <Cell key={i} fill={r.color} />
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

export function ServicesByModeChart({
  data,
}: {
  data: Array<{ mode: string; count: number }>;
}) {
  const total = data.reduce((sum, d) => sum + d.count, 0);
  const chartData: Array<Record<string, string | number>> = data.slice(0, 6).map((d) => ({
    label: d.mode,
    count: d.count,
  }));

  return (
    <Card className="py-0 gap-0 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs">
      <CardHeader className="px-4 pt-3 pb-1">
        <CardTitle className="text-xs font-bold text-slate-900 dark:text-white">
          Services by Transport Mode
        </CardTitle>
        <p className="text-[11px] text-muted-foreground">
          Air, sea, land, and custom service breakdown
        </p>
      </CardHeader>
      <CardContent className="px-4 pb-3 pt-1">
        {chartData.length === 0 ? (
          <EmptyState text="Add services to view transport mode split." />
        ) : (
          <div className="flex flex-col sm:flex-row items-center gap-3 h-[210px]">
            <div className="w-[145px] h-[145px] shrink-0">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={chartData}
                    dataKey="count"
                    nameKey="label"
                    innerRadius={40}
                    outerRadius={64}
                    paddingAngle={2}
                  >
                    {chartData.map((_, i) => (
                      <Cell key={i} fill={PALETTE[i % PALETTE.length]} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(v: number | string) => [formatExactNumber(v), "Services"]}
                    contentStyle={{ fontSize: "11px", borderRadius: "10px", border: "1px solid #e2e8f0" }}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="flex-1 w-full space-y-1.5 overflow-y-auto max-h-[180px]">
              {data.slice(0, 6).map((item, i) => {
                const pct = total > 0 ? Math.round((item.count / total) * 1000) / 10 : 0;
                return (
                  <div key={item.mode} className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="inline-flex items-center gap-1.5 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: PALETTE[i % PALETTE.length] }}
                      />
                      <span className="truncate font-medium text-slate-700 dark:text-slate-200">
                        {item.mode}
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

export function VendorServiceCoverageChart({
  data,
}: {
  data: Array<{ vendor: string; services: number; rates: number }>;
}) {
  const rows = data.slice(0, 8).map((d) => ({
    name: d.vendor.length > 14 ? `${d.vendor.slice(0, 13)}…` : d.vendor,
    services: d.services,
    rates: d.rates,
  }));

  return (
    <Card className="py-0 gap-0 rounded-xl border border-slate-200/80 dark:border-zinc-800 shadow-xs">
      <CardHeader className="px-4 pt-3 pb-1">
        <CardTitle className="text-xs font-bold text-slate-900 dark:text-white">
          Vendor Service Coverage
        </CardTitle>
        <p className="text-[11px] text-muted-foreground">
          Mapped services assigned to each vendor partner
        </p>
      </CardHeader>
      <CardContent className="px-2 pb-3 pt-1">
        {rows.length === 0 ? (
          <EmptyState text="Map services to vendors to compare coverage." />
        ) : (
          <div className="h-[210px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={rows} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="currentColor" className="opacity-10" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 10 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 10 }} axisLine={false} tickLine={false} allowDecimals={false} width={36} />
                <Tooltip
                  formatter={(v: number | string) => [formatExactNumber(v), "Services"]}
                  contentStyle={{ fontSize: "11px", borderRadius: "10px", border: "1px solid #e2e8f0" }}
                />
                <Bar dataKey="services" fill="#6366F1" radius={[6, 6, 0, 0]} maxBarSize={28} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
