"use client";

import React, { useMemo, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  TrendingUp, Search, BarChart3, Table2, Package, Wallet,
  Calendar, CreditCard, ArrowUpDown, ArrowUp, ArrowDown, X,
} from "lucide-react";
import { RadialGauge } from "@/components/ui/radial-gauge";
import { formatCompact, formatDisplayDate, getInitials } from "@/lib/core/format";

export type TopCustomerRow = {
  customer: string; shipments: number; totalSpent: number; avgOrderValue: number;
  currentBalance: number; lastShipmentDate: string | null;
  lastPaymentAmount?: number | null; lastPaymentDate?: string | null;
};

type MetricKey = "totalSpent" | "shipments" | "avgOrderValue";
type SortKey = "totalSpent" | "shipments" | "avgOrderValue" | "currentBalance" | "lastShipmentDate";

const METRIC_META: Record<MetricKey, { label: string; barClass: string; activeTabClass: string; textClass: string; ringStroke: string; softBg: string }> = {
  totalSpent: { label: "Revenue", barClass: "bg-gradient-to-r from-emerald-500 via-teal-500 to-cyan-500", activeTabClass: "bg-emerald-600 text-white shadow-sm shadow-emerald-500/25", textClass: "text-emerald-600 dark:text-emerald-400", ringStroke: "#10b981", softBg: "bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200/70 dark:border-emerald-900/50" },
  shipments: { label: "Shipments", barClass: "bg-gradient-to-r from-indigo-500 via-blue-500 to-sky-500", activeTabClass: "bg-indigo-600 text-white shadow-sm shadow-indigo-500/25", textClass: "text-indigo-600 dark:text-indigo-400", ringStroke: "#6366f1", softBg: "bg-indigo-50 dark:bg-indigo-950/30 border-indigo-200/70 dark:border-indigo-900/50" },
  avgOrderValue: { label: "Avg Order", barClass: "bg-gradient-to-r from-amber-500 via-orange-500 to-rose-500", activeTabClass: "bg-amber-500 text-white shadow-sm shadow-amber-500/25", textClass: "text-amber-600 dark:text-amber-400", ringStroke: "#f59e0b", softBg: "bg-amber-50 dark:bg-amber-950/30 border-amber-200/70 dark:border-amber-900/50" },
};

const AVATAR_PALETTES = [
  "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300",
  "bg-indigo-100 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-300",
  "bg-sky-100 text-sky-700 dark:bg-sky-900/40 dark:text-sky-300",
  "bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300",
  "bg-violet-100 text-violet-700 dark:bg-violet-900/40 dark:text-violet-300",
  "bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300",
  "bg-teal-100 text-teal-700 dark:bg-teal-900/40 dark:text-teal-300",
  "bg-cyan-100 text-cyan-700 dark:bg-cyan-900/40 dark:text-cyan-300",
];
const RANK_CLS = [
  "bg-gradient-to-br from-amber-300 to-amber-500 text-amber-950 font-black shadow-sm",
  "bg-gradient-to-br from-slate-200 to-slate-400 text-slate-900 font-black shadow-sm",
  "bg-gradient-to-br from-orange-300 to-amber-600 text-white font-black shadow-sm",
];
const LIMITS = [10, 15, 25] as const;

function getAvatarClass(name: string) {
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  return AVATAR_PALETTES[hash % AVATAR_PALETTES.length];
}

const formatExactMoney = (value: number, currency: string) => `${currency} ${Math.round(value).toLocaleString()}`;
const balanceTone = (bal: number) => Math.abs(bal) < 0.01 ? "text-emerald-600 dark:text-emerald-400" : bal < 0 ? "text-rose-600 dark:text-rose-400" : "text-amber-600 dark:text-amber-400";

function formatRelativeDate(dateStr: string | null) {
  if (!dateStr) return { formatted: "—", relative: "No activity", isRecent: false };
  const date = new Date(dateStr);
  if (isNaN(date.getTime())) return { formatted: "—", relative: "", isRecent: false };
  const diffDays = Math.floor((Date.now() - date.getTime()) / 86400000);
  const relative = diffDays <= 0 ? "Today" : diffDays === 1 ? "Yesterday" : diffDays < 30 ? `${diffDays}d ago` : diffDays < 365 ? `${Math.floor(diffDays / 30)}mo ago` : `${Math.floor(diffDays / 365)}y ago`;
  return { formatted: formatDisplayDate(date), relative, isRecent: diffDays <= 30 };
}

function RankBadge({ rank }: { rank: number }) {
  const cls = RANK_CLS[rank - 1] ?? "bg-slate-100 dark:bg-slate-700/70 text-slate-600 dark:text-slate-300 font-bold";
  return <span className={`inline-flex items-center justify-center w-6 h-6 rounded-full text-[11px] shrink-0 ${cls}`}>{rank}</span>;
}

export default function TopCustomersCard({ customers, currency = "PKR" }: { customers: TopCustomerRow[]; currency?: string }) {
  const [metric, setMetric] = useState<MetricKey>("totalSpent");
  const [view, setView] = useState<"chart" | "table">("chart");
  const [limit, setLimit] = useState<number>(10);
  const [search, setSearch] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("totalSpent");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [selectedName, setSelectedName] = useState<string | null>(null);

  const safeCustomers = useMemo(() => (customers || []).map((c) => {
    const shipments = Number(c.shipments) || 0;
    const totalSpent = Number(c.totalSpent) || 0;
    return { ...c, shipments, totalSpent, avgOrderValue: Number(c.avgOrderValue) || (shipments > 0 ? totalSpent / shipments : 0), currentBalance: Number(c.currentBalance) || 0 };
  }), [customers]);

  const grandTotals = useMemo(() => ({
    totalRevenue: safeCustomers.reduce((s, c) => s + c.totalSpent, 0),
    totalShipments: safeCustomers.reduce((s, c) => s + c.shipments, 0),
  }), [safeCustomers]);

  const globalRankMap = useMemo(() => {
    const map = new Map<string, number>();
    [...safeCustomers].sort((a, b) => b[metric] - a[metric]).forEach((c, i) => map.set(c.customer, i + 1));
    return map;
  }, [safeCustomers, metric]);

  const displayed = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = q ? safeCustomers.filter((c) => c.customer.toLowerCase().includes(q)) : [...safeCustomers];
    const key: SortKey = view === "chart" ? metric : sortKey;
    const dir = view === "chart" ? "desc" : sortDir;
    list.sort((a, b) => {
      const diff = key === "lastShipmentDate"
        ? (a.lastShipmentDate ? new Date(a.lastShipmentDate).getTime() : 0) - (b.lastShipmentDate ? new Date(b.lastShipmentDate).getTime() : 0)
        : a[key] - b[key];
      return dir === "asc" ? diff : -diff;
    });
    return list.slice(0, limit);
  }, [safeCustomers, search, view, metric, sortKey, sortDir, limit]);

  const maxMetricValue = Math.max(...displayed.map((c) => c[metric]), 1);
  const activeCustomer = displayed.find((c) => c.customer === selectedName) ?? displayed[0] ?? null;
  const activeMeta = METRIC_META[metric];
  const activeMetricTotal = metric === "avgOrderValue"
    ? (displayed.reduce((s, c) => s + c.avgOrderValue, 0) || 1)
    : metric === "totalSpent" ? grandTotals.totalRevenue : grandTotals.totalShipments;

  const handleSort = (key: SortKey) => {
    if (sortKey === key) setSortDir((d) => (d === "desc" ? "asc" : "desc"));
    else { setSortKey(key); setSortDir("desc"); }
  };
  const sortIcon = (key: SortKey) => sortKey !== key ? <ArrowUpDown className="w-3 h-3 opacity-40" /> : sortDir === "desc" ? <ArrowDown className="w-3 h-3 text-indigo-500" /> : <ArrowUp className="w-3 h-3 text-indigo-500" />;

  const activeDateInfo = activeCustomer ? formatRelativeDate(activeCustomer.lastShipmentDate) : null;
  const activePaymentDateInfo = activeCustomer?.lastPaymentDate ? formatRelativeDate(activeCustomer.lastPaymentDate) : null;
  const activeSharePct = activeCustomer && grandTotals.totalRevenue > 0 ? (activeCustomer.totalSpent / grandTotals.totalRevenue) * 100 : 0;

  return (
    <motion.div initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45, delay: 0.25 }} className="bg-white dark:bg-slate-800 p-4 sm:p-5 rounded-2xl shadow-lg border border-gray-200/80 dark:border-gray-700/80">
      <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3 pb-4 mb-4 border-b border-slate-100 dark:border-slate-700/70">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 flex items-center justify-center text-white shadow-sm shrink-0"><TrendingUp className="w-5 h-5" /></div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white leading-tight">Top Customers</h3>
              <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300">{safeCustomers.length} ranked</span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Interactive ranking across revenue, shipment volume &amp; average order value</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center relative w-full sm:w-48">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 pointer-events-none" />
            <input type="text" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Filter customer…" className="w-full h-[34px] pl-8 pr-7 rounded-xl text-xs font-medium bg-slate-50 dark:bg-slate-900/50 border border-slate-200/80 dark:border-slate-700/70 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500" />
            {search && <button type="button" onClick={() => setSearch("")} className="absolute right-2 p-0.5 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer" aria-label="Clear search"><X className="w-3.5 h-3.5" /></button>}
          </div>

          <div className="inline-flex items-center bg-slate-100 dark:bg-slate-900/60 p-1 rounded-xl border border-slate-200/60 dark:border-slate-700/60">
            {(Object.keys(METRIC_META) as MetricKey[]).map((key) => (
              <button key={key} type="button" onClick={() => { setMetric(key); setSortKey(key); setSortDir("desc"); }} className={`px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${metric === key ? METRIC_META[key].activeTabClass : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"}`}>
                {METRIC_META[key].label}
              </button>
            ))}
          </div>

          <div className="inline-flex items-center bg-slate-100 dark:bg-slate-900/60 p-1 rounded-xl border border-slate-200/60 dark:border-slate-700/60">
            {LIMITS.map((n) => (
              <button key={n} type="button" onClick={() => setLimit(n)} title={`Show top ${n} customers`} className={`px-2 py-1.5 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${limit === n ? "bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm" : "text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"}`}>{n}</button>
            ))}
          </div>

          <div className="inline-flex items-center bg-slate-100 dark:bg-slate-900/60 p-1 rounded-xl border border-slate-200/60 dark:border-slate-700/60">
            {([["chart", "Chart view", BarChart3], ["table", "Table view", Table2]] as const).map(([v, title, Icon]) => (
              <button key={v} type="button" onClick={() => setView(v)} title={title} aria-label={title} className={`p-1.5 rounded-lg transition-all cursor-pointer ${view === v ? "bg-white dark:bg-slate-700 text-indigo-600 dark:text-indigo-400 shadow-sm" : "text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"}`}>
                <Icon className="w-4 h-4" />
              </button>
            ))}
          </div>
        </div>
      </div>

      {displayed.length === 0 ? (
        <div className="py-14 text-center rounded-xl border border-dashed border-slate-200 dark:border-slate-700">
          <Package className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto mb-2" />
          <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">{search ? `No customers match "${search}"` : "No customer data available yet"}</p>
          {search && <button type="button" onClick={() => setSearch("")} className="mt-2 text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer">Clear filter</button>}
        </div>
      ) : (
        <AnimatePresence mode="wait">
          {view === "chart" ? (
            <motion.div key="chart-view" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.2 }} className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
              <div className="xl:col-span-8 space-y-2 max-h-[440px] xl:h-[440px] overflow-y-auto pr-1">
                {displayed.map((c) => {
                  const val = c[metric];
                  const pctOfMax = Math.max(2, (val / maxMetricValue) * 100);
                  const sharePct = activeMetricTotal > 0 ? (val / activeMetricTotal) * 100 : 0;
                  const isSelected = activeCustomer?.customer === c.customer;
                  const primaryText = metric === "shipments" ? `${val.toLocaleString()} shipments` : `${currency} ${formatCompact(val)}`;
                  const secondaryText = metric === "totalSpent"
                    ? `${c.shipments.toLocaleString()} shipments · Avg ${currency} ${formatCompact(c.avgOrderValue)}`
                    : metric === "shipments"
                      ? `${currency} ${formatCompact(c.totalSpent)} rev · Avg ${currency} ${formatCompact(c.avgOrderValue)}`
                      : `${currency} ${formatCompact(c.totalSpent)} rev · ${c.shipments.toLocaleString()} shipments`;
                  return (
                    <button key={c.customer} type="button" onMouseEnter={() => setSelectedName(c.customer)} onFocus={() => setSelectedName(c.customer)} onClick={() => setSelectedName(c.customer)} className={`w-full text-left rounded-xl p-2.5 sm:p-3 border transition-all cursor-pointer group ${isSelected ? `${activeMeta.softBg} shadow-sm` : "border-transparent hover:border-slate-200 dark:hover:border-slate-700 hover:bg-slate-50/90 dark:hover:bg-slate-900/40"}`}>
                      <div className="flex items-center gap-2.5 sm:gap-3">
                        <RankBadge rank={globalRankMap.get(c.customer) ?? 0} />
                        <div className={`w-8 h-8 rounded-lg flex items-center justify-center text-[11px] font-bold shrink-0 ${getAvatarClass(c.customer)}`}>{getInitials(c.customer)}</div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-baseline justify-between gap-2">
                            <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate">{c.customer}</p>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <span className={`text-xs sm:text-sm font-extrabold tabular-nums ${isSelected ? activeMeta.textClass : "text-slate-900 dark:text-white"}`}>{primaryText}</span>
                              {metric !== "avgOrderValue" && <span className="hidden sm:inline-block text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-700/80 text-slate-600 dark:text-slate-300 tabular-nums">{sharePct.toFixed(1)}%</span>}
                            </div>
                          </div>
                          <div className="w-full h-2.5 rounded-full bg-slate-100 dark:bg-slate-700/60 overflow-hidden mt-1.5">
                            <motion.div key={`${c.customer}-${metric}`} initial={{ width: 0 }} animate={{ width: `${pctOfMax}%` }} transition={{ duration: 0.45, ease: "easeOut" }} className={`h-full rounded-full ${activeMeta.barClass}`} />
                          </div>
                          <div className="flex items-center justify-between gap-2 mt-1">
                            <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{secondaryText}</span>
                            {Math.abs(c.currentBalance) >= 0.01 && (
                              <span className={`text-[10px] font-semibold shrink-0 tabular-nums ${c.currentBalance < 0 ? "text-rose-600 dark:text-rose-400" : "text-amber-600 dark:text-amber-400"}`} title={formatExactMoney(c.currentBalance, currency)}>
                                {c.currentBalance < 0 ? `Due ${currency} ${formatCompact(Math.abs(c.currentBalance))}` : `Bal ${currency} ${formatCompact(c.currentBalance)}`}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              {activeCustomer && (
                <div className="xl:col-span-4 xl:h-[440px] flex flex-col justify-between rounded-2xl border border-slate-200/80 dark:border-slate-700/80 bg-gradient-to-br from-slate-50 to-white dark:from-slate-900/70 dark:to-slate-800/80 p-4 shadow-sm">
                  <div>
                    <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200/70 dark:border-slate-700/70">
                      <span className="text-[10px] uppercase tracking-wider font-bold text-slate-500 dark:text-slate-400">Customer Snapshot</span>
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-slate-200/70 dark:bg-slate-700 text-slate-700 dark:text-slate-200">Rank #{globalRankMap.get(activeCustomer.customer) ?? "—"}</span>
                    </div>

                    <div className="flex items-center gap-3 mt-4">
                      <RadialGauge
                        value={activeSharePct}
                        size={80}
                        strokeWidth={6}
                        strokeColor={activeMeta.ringStroke}
                        trackClassName="text-slate-200 dark:text-slate-700"
                        label={`${activeSharePct >= 10 ? activeSharePct.toFixed(0) : activeSharePct.toFixed(1)}%`}
                        labelClassName="text-xs font-extrabold text-slate-900 dark:text-white"
                        subLabel="share"
                        subLabelClassName="text-[9px] font-medium normal-case tracking-normal text-slate-400 dark:text-slate-500"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white leading-snug break-words">{activeCustomer.customer}</p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">{activeSharePct.toFixed(1)}% of total top-customer revenue</p>
                        {activeDateInfo && (
                          <span className={`inline-flex items-center gap-1 mt-1.5 text-[10px] font-bold px-2 py-0.5 rounded-full ${activeDateInfo.isRecent ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-400" : "bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300"}`}>
                            <span className={`w-1.5 h-1.5 rounded-full ${activeDateInfo.isRecent ? "bg-emerald-500" : "bg-slate-400"}`} />{activeDateInfo.relative}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5 mt-4">
                      {[
                        { label: "Total Revenue", val: formatExactMoney(activeCustomer.totalSpent, currency), cls: "text-emerald-600 dark:text-emerald-400" },
                        { label: "Shipments", val: activeCustomer.shipments.toLocaleString(), cls: "text-indigo-600 dark:text-indigo-400" },
                        { label: "Avg Order Value", val: formatExactMoney(activeCustomer.avgOrderValue, currency), cls: "text-amber-600 dark:text-amber-400" },
                        { label: <><Wallet className="w-3 h-3" /> Balance</>, val: Math.abs(activeCustomer.currentBalance) < 0.01 ? "Settled" : formatExactMoney(activeCustomer.currentBalance, currency), cls: balanceTone(activeCustomer.currentBalance) },
                      ].map((stat, idx) => (
                        <div key={idx} className="rounded-xl bg-white dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700/70 p-3">
                          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1">{stat.label}</p>
                          <p className={`text-xs sm:text-sm font-extrabold mt-1 tabular-nums break-words ${stat.cls}`}>{stat.val}</p>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="pt-3 mt-3 border-t border-slate-200/70 dark:border-slate-700/70 space-y-2">
                    {activeDateInfo && (
                      <div className="flex items-center justify-between text-xs gap-2">
                        <span className="text-slate-500 dark:text-slate-400 flex items-center gap-1.5 shrink-0"><Calendar className="w-3.5 h-3.5" /> Last Shipment</span>
                        <span className="font-bold text-slate-800 dark:text-slate-200 tabular-nums">{activeDateInfo.formatted}</span>
                      </div>
                    )}
                    <div className="flex items-center justify-between text-xs gap-2">
                      <span className="text-slate-500 dark:text-slate-400 flex items-center gap-1.5 shrink-0"><CreditCard className="w-3.5 h-3.5" /> Last Payment</span>
                      {activeCustomer.lastPaymentAmount != null && activePaymentDateInfo ? (
                        <span className="font-bold text-emerald-600 dark:text-emerald-400 tabular-nums text-right truncate">
                          {formatExactMoney(activeCustomer.lastPaymentAmount, currency)}
                          <span className="text-slate-500 dark:text-slate-400 font-medium ml-1.5">· {activePaymentDateInfo.formatted}</span>
                        </span>
                      ) : <span className="font-medium text-slate-400 dark:text-slate-500">No payments</span>}
                    </div>
                    <p className="text-[10px] text-slate-400 dark:text-slate-500 pt-1 text-center">Hover or click any customer row to inspect details</p>
                  </div>
                </div>
              )}
            </motion.div>
          ) : (
            <motion.div key="table-view" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.2 }} className="overflow-x-auto rounded-xl border border-slate-200/80 dark:border-slate-700/80">
              <table className="w-full text-left border-collapse text-xs sm:text-sm">
                <thead className="bg-slate-50 dark:bg-slate-900/70 text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="py-2.5 px-3 font-bold w-12">#</th>
                    <th className="py-2.5 px-3 font-bold">Customer</th>
                    {([["shipments", "Shipments"], ["totalSpent", "Revenue"], ["avgOrderValue", "Avg Order"]] as const).map(([k, lbl]) => (
                      <th key={k} className="py-2.5 px-3 font-bold text-right">
                        <button type="button" onClick={() => handleSort(k)} className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white cursor-pointer">{lbl} {sortIcon(k)}</button>
                      </th>
                    ))}
                    <th className="py-2.5 px-3 font-bold w-32">Share</th>
                    {([["currentBalance", "Balance"], ["lastShipmentDate", "Last Active"]] as const).map(([k, lbl]) => (
                      <th key={k} className="py-2.5 px-3 font-bold text-right">
                        <button type="button" onClick={() => handleSort(k)} className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white cursor-pointer">{lbl} {sortIcon(k)}</button>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-700/60">
                  {displayed.map((c, idx) => {
                    const sharePct = grandTotals.totalRevenue > 0 ? (c.totalSpent / grandTotals.totalRevenue) * 100 : 0;
                    const dateInfo = formatRelativeDate(c.lastShipmentDate);
                    return (
                      <tr key={c.customer} onClick={() => setSelectedName(c.customer)} className="hover:bg-slate-50/90 dark:hover:bg-slate-900/40 transition-colors cursor-pointer">
                        <td className="py-2.5 px-3"><RankBadge rank={idx + 1} /></td>
                        <td className="py-2.5 px-3">
                          <div className="flex items-center gap-2.5 min-w-[160px]">
                            <div className={`w-7 h-7 rounded-lg flex items-center justify-center text-[10px] font-bold shrink-0 ${getAvatarClass(c.customer)}`}>{getInitials(c.customer)}</div>
                            <span className="font-bold text-slate-900 dark:text-white truncate max-w-[220px]">{c.customer}</span>
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-semibold text-indigo-600 dark:text-indigo-400 tabular-nums">{c.shipments.toLocaleString()}</td>
                        <td className="py-2.5 px-3 text-right font-bold text-slate-900 dark:text-white tabular-nums whitespace-nowrap" title={formatExactMoney(c.totalSpent, currency)}>{currency} {formatCompact(c.totalSpent)}</td>
                        <td className="py-2.5 px-3 text-right font-medium text-amber-600 dark:text-amber-400 tabular-nums whitespace-nowrap" title={formatExactMoney(c.avgOrderValue, currency)}>{currency} {formatCompact(c.avgOrderValue)}</td>
                        <td className="py-2.5 px-3">
                          <div className="flex items-center gap-2">
                            <div className="flex-1 h-2 rounded-full bg-slate-100 dark:bg-slate-700 overflow-hidden"><div className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-500" style={{ width: `${Math.min(100, Math.max(2, sharePct))}%` }} /></div>
                            <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 tabular-nums w-10 text-right">{sharePct.toFixed(1)}%</span>
                          </div>
                        </td>
                        <td className={`py-2.5 px-3 text-right font-semibold tabular-nums whitespace-nowrap ${balanceTone(c.currentBalance)}`} title={Math.abs(c.currentBalance) < 0.01 ? "Settled" : formatExactMoney(c.currentBalance, currency)}>
                          {Math.abs(c.currentBalance) < 0.01 ? "Settled" : `${currency} ${formatCompact(c.currentBalance)}`}
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          <span className="text-xs font-medium text-slate-600 dark:text-slate-300">{dateInfo.formatted}</span>
                          {dateInfo.relative && <span className="block text-[10px] text-slate-400">{dateInfo.relative}</span>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </motion.div>
          )}
        </AnimatePresence>
      )}
    </motion.div>
  );
}
