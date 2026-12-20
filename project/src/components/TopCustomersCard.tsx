"use client";

import React, { useMemo, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  TrendingUp,
  Search,
  BarChart3,
  Table2,
  Package,
  Wallet,
  Calendar,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  Crown,
  X,
} from "lucide-react";

export type TopCustomerRow = {
  customer: string;
  shipments: number;
  totalSpent: number;
  avgOrderValue: number;
  currentBalance: number;
  lastShipmentDate: string | null;
};

type MetricKey = "totalSpent" | "shipments" | "avgOrderValue";
type ViewMode = "chart" | "table";
type SortKey = "totalSpent" | "shipments" | "avgOrderValue" | "currentBalance" | "lastShipmentDate";

interface TopCustomersCardProps {
  customers: TopCustomerRow[];
  currency?: string;
}

const METRIC_META: Record<
  MetricKey,
  {
    label: string;
    shortLabel: string;
    barClass: string;
    activeTabClass: string;
    textClass: string;
    ringStroke: string;
    softBg: string;
  }
> = {
  totalSpent: {
    label: "Revenue",
    shortLabel: "Revenue",
    barClass: "bg-gradient-to-r from-emerald-500 via-teal-500 to-cyan-500",
    activeTabClass:
      "bg-emerald-600 text-white shadow-sm shadow-emerald-500/25",
    textClass: "text-emerald-600 dark:text-emerald-400",
    ringStroke: "#10b981",
    softBg: "bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200/70 dark:border-emerald-900/50",
  },
  shipments: {
    label: "Shipments",
    shortLabel: "Shipments",
    barClass: "bg-gradient-to-r from-indigo-500 via-blue-500 to-sky-500",
    activeTabClass:
      "bg-indigo-600 text-white shadow-sm shadow-indigo-500/25",
    textClass: "text-indigo-600 dark:text-indigo-400",
    ringStroke: "#6366f1",
    softBg: "bg-indigo-50 dark:bg-indigo-950/30 border-indigo-200/70 dark:border-indigo-900/50",
  },
  avgOrderValue: {
    label: "Avg Order",
    shortLabel: "AOV",
    barClass: "bg-gradient-to-r from-amber-500 via-orange-500 to-rose-500",
    activeTabClass:
      "bg-amber-500 text-white shadow-sm shadow-amber-500/25",
    textClass: "text-amber-600 dark:text-amber-400",
    ringStroke: "#f59e0b",
    softBg: "bg-amber-50 dark:bg-amber-950/30 border-amber-200/70 dark:border-amber-900/50",
  },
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

function getInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

function getAvatarClass(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  }
  return AVATAR_PALETTES[hash % AVATAR_PALETTES.length];
}

function formatCompact(value: number): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? "-" : "";
  if (abs >= 1_000_000_000) return `${sign}${(abs / 1_000_000_000).toFixed(abs >= 10_000_000_000 ? 1 : 2)}B`;
  if (abs >= 1_000_000) return `${sign}${(abs / 1_000_000).toFixed(abs >= 10_000_000 ? 1 : 2)}M`;
  if (abs >= 1_000) return `${sign}${(abs / 1_000).toFixed(abs >= 10_000 ? 0 : 1)}K`;
  return `${sign}${Math.round(abs).toLocaleString()}`;
}

function formatExactMoney(value: number, currency: string): string {
  return `${currency} ${Math.round(value).toLocaleString()}`;
}

function formatRelativeDate(dateStr: string | null): { formatted: string; relative: string; isRecent: boolean } {
  if (!dateStr) return { formatted: "—", relative: "No activity", isRecent: false };
  const date = new Date(dateStr);
  if (isNaN(date.getTime())) return { formatted: "—", relative: "", isRecent: false };

  const formatted = date.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });

  const diffDays = Math.floor((Date.now() - date.getTime()) / (1000 * 60 * 60 * 24));
  let relative = "";
  if (diffDays <= 0) relative = "Today";
  else if (diffDays === 1) relative = "Yesterday";
  else if (diffDays < 30) relative = `${diffDays}d ago`;
  else if (diffDays < 365) relative = `${Math.floor(diffDays / 30)}mo ago`;
  else relative = `${Math.floor(diffDays / 365)}y ago`;

  return { formatted, relative, isRecent: diffDays <= 30 };
}

function ShareDonut({
  percent,
  strokeColor,
}: {
  percent: number;
  strokeColor: string;
}) {
  const clamped = Math.max(0, Math.min(100, percent));
  const r = 28;
  const c = 2 * Math.PI * r;
  const dashOffset = c - (clamped / 100) * c;

  return (
    <div className="relative w-20 h-20 flex items-center justify-center shrink-0">
      <svg className="w-20 h-20 -rotate-90" viewBox="0 0 72 72">
        <circle
          cx="36"
          cy="36"
          r={r}
          fill="none"
          stroke="currentColor"
          strokeWidth="6"
          className="text-slate-200 dark:text-slate-700"
        />
        <motion.circle
          cx="36"
          cy="36"
          r={r}
          fill="none"
          stroke={strokeColor}
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray={c}
          initial={{ strokeDashoffset: c }}
          animate={{ strokeDashoffset: dashOffset }}
          transition={{ duration: 0.55, ease: "easeOut" }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-xs font-extrabold text-slate-900 dark:text-white leading-none">
          {clamped >= 10 ? clamped.toFixed(0) : clamped.toFixed(1)}%
        </span>
        <span className="text-[9px] font-medium text-slate-400 dark:text-slate-500 mt-0.5">
          share
        </span>
      </div>
    </div>
  );
}

const LIMITS = [5, 10, 15, 25] as const;

export default function TopCustomersCard({
  customers,
  currency = "PKR",
}: TopCustomersCardProps) {
  const [metric, setMetric] = useState<MetricKey>("totalSpent");
  const [view, setView] = useState<ViewMode>("chart");
  const [limit, setLimit] = useState<number>(10);
  const [search, setSearch] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("totalSpent");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [selectedName, setSelectedName] = useState<string | null>(null);

  const safeCustomers = useMemo(
    () =>
      (customers || []).map((c) => ({
        ...c,
        shipments: Number(c.shipments) || 0,
        totalSpent: Number(c.totalSpent) || 0,
        avgOrderValue:
          Number(c.avgOrderValue) ||
          ((Number(c.shipments) || 0) > 0
            ? (Number(c.totalSpent) || 0) / Number(c.shipments)
            : 0),
        currentBalance: Number(c.currentBalance) || 0,
      })),
    [customers]
  );

  // Totals across all returned top customers (for accurate % share calculation)
  const grandTotals = useMemo(() => {
    const totalRevenue = safeCustomers.reduce((s, c) => s + c.totalSpent, 0);
    const totalShipments = safeCustomers.reduce((s, c) => s + c.shipments, 0);
    const weightedAov = totalShipments > 0 ? totalRevenue / totalShipments : 0;
    const leader = [...safeCustomers].sort((a, b) => b.totalSpent - a.totalSpent)[0] ?? null;
    const leaderShare =
      leader && totalRevenue > 0 ? (leader.totalSpent / totalRevenue) * 100 : 0;
    return { totalRevenue, totalShipments, weightedAov, leader, leaderShare };
  }, [safeCustomers]);

  // Global rank map per active metric so rank badges remain accurate when searching
  const globalRankMap = useMemo(() => {
    const sorted = [...safeCustomers].sort((a, b) => b[metric] - a[metric]);
    const map = new Map<string, number>();
    sorted.forEach((c, idx) => map.set(c.customer, idx + 1));
    return map;
  }, [safeCustomers, metric]);

  const filteredSorted = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = q
      ? safeCustomers.filter((c) => c.customer.toLowerCase().includes(q))
      : [...safeCustomers];

    const keyToUse: SortKey = view === "chart" ? metric : sortKey;
    const dir = view === "chart" ? "desc" : sortDir;

    list.sort((a, b) => {
      if (keyToUse === "lastShipmentDate") {
        const ta = a.lastShipmentDate ? new Date(a.lastShipmentDate).getTime() : 0;
        const tb = b.lastShipmentDate ? new Date(b.lastShipmentDate).getTime() : 0;
        return dir === "asc" ? ta - tb : tb - ta;
      }
      const diff = a[keyToUse] - b[keyToUse];
      return dir === "asc" ? diff : -diff;
    });

    return list;
  }, [safeCustomers, search, view, metric, sortKey, sortDir]);

  const displayed = useMemo(
    () => filteredSorted.slice(0, limit),
    [filteredSorted, limit]
  );

  const maxMetricValue = useMemo(() => {
    if (displayed.length === 0) return 1;
    return Math.max(...displayed.map((c) => c[metric]), 1);
  }, [displayed, metric]);

  // Active customer for the right-hand snapshot panel
  const activeCustomer = useMemo(() => {
    if (displayed.length === 0) return null;
    if (selectedName) {
      const found = displayed.find((c) => c.customer === selectedName);
      if (found) return found;
    }
    return displayed[0];
  }, [displayed, selectedName]);

  const activeMeta = METRIC_META[metric];

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === "desc" ? "asc" : "desc"));
    } else {
      setSortKey(key);
      setSortDir("desc");
    }
  };

  const renderSortIcon = (key: SortKey) => {
    if (sortKey !== key) return <ArrowUpDown className="w-3 h-3 opacity-40" />;
    return sortDir === "desc" ? (
      <ArrowDown className="w-3 h-3 text-indigo-500" />
    ) : (
      <ArrowUp className="w-3 h-3 text-indigo-500" />
    );
  };

  const renderRankBadge = (rank: number) => {
    if (rank === 1) {
      return (
        <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-gradient-to-br from-amber-300 to-amber-500 text-amber-950 text-[11px] font-black shadow-sm shrink-0">
          1
        </span>
      );
    }
    if (rank === 2) {
      return (
        <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-gradient-to-br from-slate-200 to-slate-400 text-slate-900 text-[11px] font-black shadow-sm shrink-0">
          2
        </span>
      );
    }
    if (rank === 3) {
      return (
        <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-gradient-to-br from-orange-300 to-amber-600 text-white text-[11px] font-black shadow-sm shrink-0">
          3
        </span>
      );
    }
    return (
      <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-slate-100 dark:bg-slate-700/70 text-slate-600 dark:text-slate-300 text-[11px] font-bold shrink-0">
        {rank}
      </span>
    );
  };

  const activeMetricTotal = useMemo(() => {
    if (metric === "avgOrderValue") {
      return displayed.length > 0
        ? displayed.reduce((s, c) => s + c.avgOrderValue, 0)
        : 1;
    }
    return metric === "totalSpent"
      ? grandTotals.totalRevenue
      : grandTotals.totalShipments;
  }, [metric, displayed, grandTotals]);

  const activeDateInfo = activeCustomer
    ? formatRelativeDate(activeCustomer.lastShipmentDate)
    : null;

  const activeSharePct = activeCustomer
    ? grandTotals.totalRevenue > 0
      ? (activeCustomer.totalSpent / grandTotals.totalRevenue) * 100
      : 0
    : 0;

  return (
    <motion.div
      initial={{ opacity: 0, y: 18 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, delay: 0.25 }}
      className="bg-white dark:bg-slate-800 p-4 sm:p-5 rounded-2xl shadow-lg border border-gray-200/80 dark:border-gray-700/80"
    >
      {/* Header & Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-700/70">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 flex items-center justify-center text-white shadow-sm shrink-0">
            <TrendingUp className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white leading-tight">
                Top Customers
              </h3>
              <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300">
                {safeCustomers.length} ranked
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Interactive ranking across revenue, shipment volume &amp; average order value
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Metric switcher */}
          <div className="inline-flex items-center bg-slate-100 dark:bg-slate-900/60 p-1 rounded-xl border border-slate-200/60 dark:border-slate-700/60">
            {(Object.keys(METRIC_META) as MetricKey[]).map((key) => {
              const isActive = metric === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    setMetric(key);
                    setSortKey(key);
                    setSortDir("desc");
                  }}
                  className={`px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                    isActive
                      ? METRIC_META[key].activeTabClass
                      : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                  }`}
                >
                  {METRIC_META[key].label}
                </button>
              );
            })}
          </div>

          {/* Limit switcher */}
          <div className="inline-flex items-center bg-slate-100 dark:bg-slate-900/60 p-1 rounded-xl border border-slate-200/60 dark:border-slate-700/60">
            {LIMITS.map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setLimit(n)}
                className={`px-2 py-1.5 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                  limit === n
                    ? "bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm"
                    : "text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
                }`}
                title={`Show top ${n} customers`}
              >
                {n}
              </button>
            ))}
          </div>

          {/* View toggle */}
          <div className="inline-flex items-center bg-slate-100 dark:bg-slate-900/60 p-1 rounded-xl border border-slate-200/60 dark:border-slate-700/60">
            <button
              type="button"
              onClick={() => setView("chart")}
              className={`p-1.5 rounded-lg transition-all cursor-pointer ${
                view === "chart"
                  ? "bg-white dark:bg-slate-700 text-indigo-600 dark:text-indigo-400 shadow-sm"
                  : "text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
              }`}
              title="Chart view"
              aria-label="Chart view"
            >
              <BarChart3 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setView("table")}
              className={`p-1.5 rounded-lg transition-all cursor-pointer ${
                view === "table"
                  ? "bg-white dark:bg-slate-700 text-indigo-600 dark:text-indigo-400 shadow-sm"
                  : "text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
              }`}
              title="Table view"
              aria-label="Table view"
            >
              <Table2 className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* KPI Strip + Search */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-2.5 my-4">
        <div className="rounded-xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200/60 dark:border-slate-700/60 px-3 py-2.5">
          <p className="text-[10px] uppercase tracking-wider font-bold text-slate-500 dark:text-slate-400">
            Total Revenue
          </p>
          <p
            className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white mt-0.5 truncate"
            title={formatExactMoney(grandTotals.totalRevenue, currency)}
          >
            {currency} {formatCompact(grandTotals.totalRevenue)}
          </p>
        </div>
        <div className="rounded-xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200/60 dark:border-slate-700/60 px-3 py-2.5">
          <p className="text-[10px] uppercase tracking-wider font-bold text-slate-500 dark:text-slate-400">
            Total Shipments
          </p>
          <p className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white mt-0.5">
            {grandTotals.totalShipments.toLocaleString()}
          </p>
        </div>
        <div className="rounded-xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200/60 dark:border-slate-700/60 px-3 py-2.5">
          <p className="text-[10px] uppercase tracking-wider font-bold text-slate-500 dark:text-slate-400">
            Avg Order Value
          </p>
          <p
            className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white mt-0.5 truncate"
            title={formatExactMoney(grandTotals.weightedAov, currency)}
          >
            {currency} {formatCompact(grandTotals.weightedAov)}
          </p>
        </div>
        <div className="rounded-xl bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200/70 dark:border-amber-900/40 px-3 py-2.5">
          <p className="text-[10px] uppercase tracking-wider font-bold text-amber-700 dark:text-amber-400 flex items-center gap-1">
            <Crown className="w-3 h-3" /> #1 Share
          </p>
          <p
            className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white mt-0.5 truncate"
            title={grandTotals.leader?.customer || ""}
          >
            {grandTotals.leaderShare.toFixed(1)}%
            {grandTotals.leader ? (
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 ml-1">
                · {grandTotals.leader.customer}
              </span>
            ) : null}
          </p>
        </div>

        {/* Search box */}
        <div className="col-span-2 lg:col-span-1 flex items-center relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter customer…"
            className="w-full h-full min-h-[44px] pl-9 pr-8 rounded-xl text-xs font-medium bg-slate-50 dark:bg-slate-900/50 border border-slate-200/80 dark:border-slate-700/70 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch("")}
              className="absolute right-2.5 p-0.5 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
              aria-label="Clear search"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Empty State */}
      {displayed.length === 0 ? (
        <div className="py-14 text-center rounded-xl border border-dashed border-slate-200 dark:border-slate-700">
          <Package className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto mb-2" />
          <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">
            {search ? `No customers match "${search}"` : "No customer data available yet"}
          </p>
          {search && (
            <button
              type="button"
              onClick={() => setSearch("")}
              className="mt-2 text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
            >
              Clear filter
            </button>
          )}
        </div>
      ) : (
        <AnimatePresence mode="wait">
          {view === "chart" ? (
            <motion.div
              key="chart-view"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2 }}
              className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start"
            >
              {/* Ranked Horizontal Bars */}
              <div className="xl:col-span-8 space-y-2 max-h-[500px] overflow-y-auto pr-1">
                {displayed.map((c) => {
                  const rank = globalRankMap.get(c.customer) ?? 0;
                  const val = c[metric];
                  const pctOfMax = Math.max(2, (val / maxMetricValue) * 100);
                  const sharePct =
                    activeMetricTotal > 0 ? (val / activeMetricTotal) * 100 : 0;
                  const isSelected = activeCustomer?.customer === c.customer;
                  const primaryFormatted =
                    metric === "shipments"
                      ? `${val.toLocaleString()} shipments`
                      : `${currency} ${formatCompact(val)}`;

                  const secondaryText =
                    metric === "totalSpent"
                      ? `${c.shipments.toLocaleString()} shipments · Avg ${currency} ${formatCompact(c.avgOrderValue)}`
                      : metric === "shipments"
                      ? `${currency} ${formatCompact(c.totalSpent)} rev · Avg ${currency} ${formatCompact(c.avgOrderValue)}`
                      : `${currency} ${formatCompact(c.totalSpent)} rev · ${c.shipments.toLocaleString()} shipments`;

                  return (
                    <button
                      key={c.customer}
                      type="button"
                      onMouseEnter={() => setSelectedName(c.customer)}
                      onFocus={() => setSelectedName(c.customer)}
                      onClick={() => setSelectedName(c.customer)}
                      className={`w-full text-left rounded-xl p-2.5 sm:p-3 border transition-all cursor-pointer group ${
                        isSelected
                          ? `${activeMeta.softBg} shadow-sm`
                          : "border-transparent hover:border-slate-200 dark:hover:border-slate-700 hover:bg-slate-50/90 dark:hover:bg-slate-900/40"
                      }`}
                    >
                      <div className="flex items-center gap-2.5 sm:gap-3">
                        {renderRankBadge(rank)}
                        <div
                          className={`w-8 h-8 rounded-lg flex items-center justify-center text-[11px] font-bold shrink-0 ${getAvatarClass(
                            c.customer
                          )}`}
                        >
                          {getInitials(c.customer)}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-baseline justify-between gap-2">
                            <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate">
                              {c.customer}
                            </p>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <span
                                className={`text-xs sm:text-sm font-extrabold tabular-nums ${
                                  isSelected
                                    ? activeMeta.textClass
                                    : "text-slate-900 dark:text-white"
                                }`}
                              >
                                {primaryFormatted}
                              </span>
                              {metric !== "avgOrderValue" && (
                                <span className="hidden sm:inline-block text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-700/80 text-slate-600 dark:text-slate-300 tabular-nums">
                                  {sharePct.toFixed(1)}%
                                </span>
                              )}
                            </div>
                          </div>

                          {/* Progress bar */}
                          <div className="w-full h-2.5 rounded-full bg-slate-100 dark:bg-slate-700/60 overflow-hidden mt-1.5">
                            <motion.div
                              key={`${c.customer}-${metric}`}
                              initial={{ width: 0 }}
                              animate={{ width: `${pctOfMax}%` }}
                              transition={{ duration: 0.45, ease: "easeOut" }}
                              className={`h-full rounded-full ${activeMeta.barClass}`}
                            />
                          </div>

                          <div className="flex items-center justify-between gap-2 mt-1">
                            <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                              {secondaryText}
                            </span>
                            {Math.abs(c.currentBalance) >= 0.01 && (
                              <span
                                className={`text-[10px] font-semibold shrink-0 tabular-nums ${
                                  c.currentBalance < 0
                                    ? "text-rose-600 dark:text-rose-400"
                                    : "text-amber-600 dark:text-amber-400"
                                }`}
                                title={formatExactMoney(c.currentBalance, currency)}
                              >
                                {c.currentBalance < 0
                                  ? `Due ${currency} ${formatCompact(Math.abs(c.currentBalance))}`
                                  : `Bal ${currency} ${formatCompact(c.currentBalance)}`}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Dynamic Customer Snapshot Panel */}
              {activeCustomer && (
                <div className="xl:col-span-4 xl:sticky xl:top-4 rounded-2xl border border-slate-200/80 dark:border-slate-700/80 bg-gradient-to-br from-slate-50 to-white dark:from-slate-900/70 dark:to-slate-800/80 p-4 shadow-sm">
                  <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200/70 dark:border-slate-700/70">
                    <span className="text-[10px] uppercase tracking-wider font-bold text-slate-500 dark:text-slate-400">
                      Customer Snapshot
                    </span>
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-slate-200/70 dark:bg-slate-700 text-slate-700 dark:text-slate-200">
                      Rank #{globalRankMap.get(activeCustomer.customer) ?? "—"}
                    </span>
                  </div>

                  <div className="flex items-center gap-3 mt-4">
                    <ShareDonut
                      percent={activeSharePct}
                      strokeColor={activeMeta.ringStroke}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white leading-snug break-words">
                        {activeCustomer.customer}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                        {activeSharePct.toFixed(1)}% of total top-customer revenue
                      </p>
                      {activeDateInfo && (
                        <span
                          className={`inline-flex items-center gap-1 mt-1.5 text-[10px] font-bold px-2 py-0.5 rounded-full ${
                            activeDateInfo.isRecent
                              ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-400"
                              : "bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300"
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              activeDateInfo.isRecent ? "bg-emerald-500" : "bg-slate-400"
                            }`}
                          />
                          {activeDateInfo.relative}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 mt-4">
                    <div className="rounded-xl bg-white dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700/70 p-3">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Total Revenue
                      </p>
                      <p className="text-xs sm:text-sm font-extrabold text-emerald-600 dark:text-emerald-400 mt-1 tabular-nums break-words">
                        {formatExactMoney(activeCustomer.totalSpent, currency)}
                      </p>
                    </div>
                    <div className="rounded-xl bg-white dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700/70 p-3">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Shipments
                      </p>
                      <p className="text-xs sm:text-sm font-extrabold text-indigo-600 dark:text-indigo-400 mt-1 tabular-nums">
                        {activeCustomer.shipments.toLocaleString()}
                      </p>
                    </div>
                    <div className="rounded-xl bg-white dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700/70 p-3">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Avg Order Value
                      </p>
                      <p className="text-xs sm:text-sm font-extrabold text-amber-600 dark:text-amber-400 mt-1 tabular-nums break-words">
                        {formatExactMoney(activeCustomer.avgOrderValue, currency)}
                      </p>
                    </div>
                    <div className="rounded-xl bg-white dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700/70 p-3">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1">
                        <Wallet className="w-3 h-3" /> Balance
                      </p>
                      <p
                        className={`text-xs sm:text-sm font-extrabold mt-1 tabular-nums break-words ${
                          Math.abs(activeCustomer.currentBalance) < 0.01
                            ? "text-emerald-600 dark:text-emerald-400"
                            : activeCustomer.currentBalance < 0
                            ? "text-rose-600 dark:text-rose-400"
                            : "text-amber-600 dark:text-amber-400"
                        }`}
                      >
                        {Math.abs(activeCustomer.currentBalance) < 0.01
                          ? "Settled"
                          : formatExactMoney(activeCustomer.currentBalance, currency)}
                      </p>
                    </div>
                  </div>

                  {activeDateInfo && (
                    <div className="mt-3 pt-3 border-t border-slate-200/70 dark:border-slate-700/70 flex items-center justify-between text-xs">
                      <span className="text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                        <Calendar className="w-3.5 h-3.5" /> Last Shipment
                      </span>
                      <span className="font-bold text-slate-800 dark:text-slate-200">
                        {activeDateInfo.formatted}
                      </span>
                    </div>
                  )}

                  <p className="text-[10px] text-slate-400 dark:text-slate-500 mt-3 text-center">
                    Hover or click any customer row to inspect details
                  </p>
                </div>
              )}
            </motion.div>
          ) : (
            <motion.div
              key="table-view"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2 }}
              className="overflow-x-auto rounded-xl border border-slate-200/80 dark:border-slate-700/80"
            >
              <table className="w-full text-left border-collapse text-xs sm:text-sm">
                <thead className="bg-slate-50 dark:bg-slate-900/70 text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="py-2.5 px-3 font-bold w-12">#</th>
                    <th className="py-2.5 px-3 font-bold">Customer</th>
                    <th className="py-2.5 px-3 font-bold text-right">
                      <button
                        type="button"
                        onClick={() => handleSort("shipments")}
                        className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                      >
                        Shipments {renderSortIcon("shipments")}
                      </button>
                    </th>
                    <th className="py-2.5 px-3 font-bold text-right">
                      <button
                        type="button"
                        onClick={() => handleSort("totalSpent")}
                        className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                      >
                        Revenue {renderSortIcon("totalSpent")}
                      </button>
                    </th>
                    <th className="py-2.5 px-3 font-bold text-right">
                      <button
                        type="button"
                        onClick={() => handleSort("avgOrderValue")}
                        className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                      >
                        Avg Order {renderSortIcon("avgOrderValue")}
                      </button>
                    </th>
                    <th className="py-2.5 px-3 font-bold w-32">Share</th>
                    <th className="py-2.5 px-3 font-bold text-right">
                      <button
                        type="button"
                        onClick={() => handleSort("currentBalance")}
                        className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                      >
                        Balance {renderSortIcon("currentBalance")}
                      </button>
                    </th>
                    <th className="py-2.5 px-3 font-bold text-right">
                      <button
                        type="button"
                        onClick={() => handleSort("lastShipmentDate")}
                        className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                      >
                        Last Active {renderSortIcon("lastShipmentDate")}
                      </button>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-700/60">
                  {displayed.map((c, idx) => {
                    const sharePct =
                      grandTotals.totalRevenue > 0
                        ? (c.totalSpent / grandTotals.totalRevenue) * 100
                        : 0;
                    const dateInfo = formatRelativeDate(c.lastShipmentDate);
                    return (
                      <tr
                        key={c.customer}
                        onClick={() => setSelectedName(c.customer)}
                        className="hover:bg-slate-50/90 dark:hover:bg-slate-900/40 transition-colors cursor-pointer"
                      >
                        <td className="py-2.5 px-3">{renderRankBadge(idx + 1)}</td>
                        <td className="py-2.5 px-3">
                          <div className="flex items-center gap-2.5 min-w-[160px]">
                            <div
                              className={`w-7 h-7 rounded-lg flex items-center justify-center text-[10px] font-bold shrink-0 ${getAvatarClass(
                                c.customer
                              )}`}
                            >
                              {getInitials(c.customer)}
                            </div>
                            <span className="font-bold text-slate-900 dark:text-white truncate max-w-[220px]">
                              {c.customer}
                            </span>
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-semibold text-indigo-600 dark:text-indigo-400 tabular-nums">
                          {c.shipments.toLocaleString()}
                        </td>
                        <td
                          className="py-2.5 px-3 text-right font-bold text-slate-900 dark:text-white tabular-nums whitespace-nowrap"
                          title={formatExactMoney(c.totalSpent, currency)}
                        >
                          {currency} {formatCompact(c.totalSpent)}
                        </td>
                        <td
                          className="py-2.5 px-3 text-right font-medium text-amber-600 dark:text-amber-400 tabular-nums whitespace-nowrap"
                          title={formatExactMoney(c.avgOrderValue, currency)}
                        >
                          {currency} {formatCompact(c.avgOrderValue)}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="flex items-center gap-2">
                            <div className="flex-1 h-2 rounded-full bg-slate-100 dark:bg-slate-700 overflow-hidden">
                              <div
                                className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-500"
                                style={{ width: `${Math.min(100, Math.max(2, sharePct))}%` }}
                              />
                            </div>
                            <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 tabular-nums w-10 text-right">
                              {sharePct.toFixed(1)}%
                            </span>
                          </div>
                        </td>
                        <td
                          className={`py-2.5 px-3 text-right font-semibold tabular-nums whitespace-nowrap ${
                            Math.abs(c.currentBalance) < 0.01
                              ? "text-emerald-600 dark:text-emerald-400"
                              : c.currentBalance < 0
                              ? "text-rose-600 dark:text-rose-400"
                              : "text-amber-600 dark:text-amber-400"
                          }`}
                          title={
                            Math.abs(c.currentBalance) < 0.01
                              ? "Settled"
                              : formatExactMoney(c.currentBalance, currency)
                          }
                        >
                          {Math.abs(c.currentBalance) < 0.01
                            ? "Settled"
                            : `${currency} ${formatCompact(c.currentBalance)}`}
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                            {dateInfo.formatted}
                          </span>
                          {dateInfo.relative && (
                            <span className="block text-[10px] text-slate-400">
                              {dateInfo.relative}
                            </span>
                          )}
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
