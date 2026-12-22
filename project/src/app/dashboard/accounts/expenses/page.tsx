"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { format, parseISO } from "date-fns";
import {
  ArrowDownRight,
  ArrowUpDown,
  ArrowUpRight,
  BarChart3,
  Building2,
  Calendar,
  CreditCard,
  FileText,
  Layers,
  PieChart as PieChartIcon,
  Printer,
  Receipt,
  RefreshCw,
  Search,
  Table,
  TrendingDown,
  Upload,
  Wallet,
  X,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  LabelList,
  Legend,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { TablePagination, type TablePageSize } from "@/components/TablePagination";
import { printReport } from "@/lib/reportPrint";
import { ReportBackButton } from "@/components/ReportBackButton";

type PeriodOption =
  | "all"
  | "month"
  | "last3month"
  | "last6month"
  | "last12month"
  | "financialyear"
  | "custom";

type ScopeOption = "all" | "operating" | "vendor";
type SortField = "date" | "category" | "payee" | "mode" | "amount";
type SortOrder = "asc" | "desc";

type ExpenseReportData = {
  period: PeriodOption;
  range: { from: string | null; to: string };
  kpis: {
    totalExpenses: number;
    operatingExpenses: number;
    vendorExpenses: number;
    transactionCount: number;
    averageExpense: number;
    topCategory: { name: string; amount: number; count: number; sharePct: number } | null;
    topPayee: { name: string; type: string; amount: number; count: number; sharePct: number } | null;
    glTotalExpense: number;
    prevTotalExpenses: number | null;
    changePct: number | null;
  };
  monthlyTrend: Array<{
    monthKey: string;
    month: string;
    operating: number;
    vendor: number;
    total: number;
    count: number;
  }>;
  categoryBreakdown: Array<{
    name: string;
    amount: number;
    count: number;
    sharePct: number;
  }>;
  modeBreakdown: Array<{
    mode: string;
    amount: number;
    count: number;
    sharePct: number;
  }>;
  topPayees: Array<{
    name: string;
    type: string;
    amount: number;
    count: number;
    sharePct: number;
  }>;
  glAccounts: Array<{
    id: number;
    code: string;
    name: string;
    type: string;
    debit: number;
    credit: number;
    net: number;
    entryCount: number;
    sharePct: number;
  }>;
  filterOptions: {
    categories: string[];
    modes: string[];
  };
  transactions: Array<{
    id: number;
    date: string;
    category: string;
    partyType: string;
    payee: string;
    toVendorId: number | null;
    mode: string;
    reference: string;
    invoice: string;
    description: string;
    amount: number;
  }>;
};

const CHART_COLORS = [
  "#2563eb",
  "#f97316",
  "#10b981",
  "#8b5cf6",
  "#ef4444",
  "#06b6d4",
  "#f59e0b",
  "#ec4899",
  "#64748b",
];

const formatAmount = (value: number) =>
  Number(value || 0).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

const formatCompact = (value: number) => {
  const n = Number(value || 0);
  const abs = Math.abs(n);
  if (abs >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `${(n / 1_000).toFixed(0)}k`;
  return n.toFixed(0);
};

const formatModeLabel = (mode: string) =>
  (mode || "OTHER")
    .replace(/_/g, " ")
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());

const PERIOD_LABELS: Record<PeriodOption, string> = {
  all: "All Time",
  month: "This Month",
  last3month: "Last 3 Months",
  last6month: "Last 6 Months",
  last12month: "Last 12 Months",
  financialyear: "Financial Year",
  custom: "Custom Range",
};

const escapeHtml = (value: unknown): string =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeDonutSlicePath(
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  startAngle: number,
  endAngle: number
): string {
  const sweep = endAngle - startAngle;
  if (sweep <= 0.01) return "";
  if (sweep >= 359.99) {
    // Full donut via two 180° arcs (works in both browser SVG and @react-pdf/renderer)
    const mid = startAngle + 180;
    const o1 = polarToCartesian(cx, cy, outerR, startAngle);
    const o2 = polarToCartesian(cx, cy, outerR, mid);
    const i1 = polarToCartesian(cx, cy, innerR, startAngle);
    const i2 = polarToCartesian(cx, cy, innerR, mid);
    return [
      `M ${o1.x} ${o1.y}`,
      `A ${outerR} ${outerR} 0 1 1 ${o2.x} ${o2.y}`,
      `A ${outerR} ${outerR} 0 1 1 ${o1.x} ${o1.y}`,
      `M ${i1.x} ${i1.y}`,
      `A ${innerR} ${innerR} 0 1 0 ${i2.x} ${i2.y}`,
      `A ${innerR} ${innerR} 0 1 0 ${i1.x} ${i1.y}`,
      "Z",
    ].join(" ");
  }

  const outerStart = polarToCartesian(cx, cy, outerR, startAngle);
  const outerEnd = polarToCartesian(cx, cy, outerR, endAngle);
  const innerEnd = polarToCartesian(cx, cy, innerR, endAngle);
  const innerStart = polarToCartesian(cx, cy, innerR, startAngle);
  const largeArc = sweep > 180 ? 1 : 0;

  return [
    `M ${outerStart.x} ${outerStart.y}`,
    `A ${outerR} ${outerR} 0 ${largeArc} 1 ${outerEnd.x} ${outerEnd.y}`,
    `L ${innerEnd.x} ${innerEnd.y}`,
    `A ${innerR} ${innerR} 0 ${largeArc} 0 ${innerStart.x} ${innerStart.y}`,
    "Z",
  ].join(" ");
}

type DonutSlice = {
  name: string;
  amount: number;
  count: number;
  sharePct: number;
  color: string;
  path: string;
};

function buildDonutSlices(
  items: Array<{ name: string; amount: number; count: number; sharePct: number }>,
  cx: number,
  cy: number,
  outerR: number,
  innerR: number
): DonutSlice[] {
  const positive = items.filter((item) => item.amount > 0);
  const sum = positive.reduce((acc, item) => acc + item.amount, 0);
  if (sum <= 0) return [];

  let cursor = 0;
  return positive.map((item, idx) => {
    const sweep = (item.amount / sum) * 360;
    const startAngle = cursor;
    const endAngle = cursor + sweep;
    cursor = endAngle;
    return {
      ...item,
      color: CHART_COLORS[idx % CHART_COLORS.length],
      path: describeDonutSlicePath(cx, cy, outerR, innerR, startAngle, endAngle),
    };
  });
}

export default function ExpensesDetailReportPage() {
  const [data, setData] = useState<ExpenseReportData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isGeneratingPDF, setIsGeneratingPDF] = useState(false);

  const [period, setPeriod] = useState<PeriodOption>("month");
  const [customStartDate, setCustomStartDate] = useState("");
  const [customEndDate, setCustomEndDate] = useState("");
  const [scope, setScope] = useState<ScopeOption>("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [modeFilter, setModeFilter] = useState("all");
  const [searchTerm, setSearchTerm] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");

  const [activeTab, setActiveTab] = useState<"transactions" | "gl">("transactions");
  const [sortField, setSortField] = useState<SortField>("date");
  const [sortOrder, setSortOrder] = useState<SortOrder>("desc");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<TablePageSize>(10);

  // Debounce search so charts + API don't flicker on every keystroke
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(searchTerm.trim()), 300);
    return () => clearTimeout(timer);
  }, [searchTerm]);

  const fetchReport = useCallback(async () => {
    if (period === "custom" && (!customStartDate || !customEndDate)) {
      return;
    }

    try {
      setLoading(true);
      setError(null);

      const params = new URLSearchParams({
        period,
        scope,
        category: categoryFilter,
        mode: modeFilter,
      });

      if (debouncedSearch) {
        params.set("search", debouncedSearch);
      }

      if (period === "custom" && customStartDate && customEndDate) {
        const [sy, sm, sd] = customStartDate.split("-").map(Number);
        const [ey, em, ed] = customEndDate.split("-").map(Number);
        const startObj = new Date(sy, sm - 1, sd, 0, 0, 0, 0);
        const endObj = new Date(ey, em - 1, ed, 23, 59, 59, 999);
        if (!isNaN(startObj.getTime()) && !isNaN(endObj.getTime())) {
          params.set("fromDate", startObj.toISOString());
          params.set("toDate", endObj.toISOString());
        }
      }

      const res = await fetch(`/api/accounts/expenses-report?${params.toString()}`);
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json?.error || "Failed to load expenses report");
      }
      setData(json);
      setPage(1);
    } catch (err: any) {
      console.error("Expenses report fetch error:", err);
      setError(err?.message || "Failed to load expenses report");
    } finally {
      setLoading(false);
    }
  }, [period, customStartDate, customEndDate, scope, categoryFilter, modeFilter, debouncedSearch]);

  useEffect(() => {
    fetchReport();
  }, [fetchReport]);

  const sortedTransactions = useMemo(() => {
    const list = [...(data?.transactions || [])];
    list.sort((a, b) => {
      let aVal: string | number = 0;
      let bVal: string | number = 0;
      switch (sortField) {
        case "date":
          aVal = new Date(a.date).getTime();
          bVal = new Date(b.date).getTime();
          break;
        case "category":
          aVal = a.category.toLowerCase();
          bVal = b.category.toLowerCase();
          break;
        case "payee":
          aVal = a.payee.toLowerCase();
          bVal = b.payee.toLowerCase();
          break;
        case "mode":
          aVal = a.mode.toLowerCase();
          bVal = b.mode.toLowerCase();
          break;
        case "amount":
          aVal = Number(a.amount || 0);
          bVal = Number(b.amount || 0);
          break;
      }
      if (aVal < bVal) return sortOrder === "asc" ? -1 : 1;
      if (aVal > bVal) return sortOrder === "asc" ? 1 : -1;
      return 0;
    });
    return list;
  }, [data?.transactions, sortField, sortOrder]);

  const totalPages =
    pageSize === "all" ? 1 : Math.max(1, Math.ceil(sortedTransactions.length / pageSize));
  const paginatedTransactions =
    pageSize === "all"
      ? sortedTransactions
      : sortedTransactions.slice((page - 1) * pageSize, page * pageSize);

  const pieData = useMemo(() => {
    const categories = data?.categoryBreakdown || [];
    if (categories.length <= 7) return categories;
    const top = categories.slice(0, 7);
    const otherAmount = categories.slice(7).reduce((s, c) => s + c.amount, 0);
    const otherCount = categories.slice(7).reduce((s, c) => s + c.count, 0);
    const total = data?.kpis.totalExpenses || 1;
    return [
      ...top,
      {
        name: "Other",
        amount: Math.round(otherAmount * 100) / 100,
        count: otherCount,
        sharePct: Math.round((otherAmount / total) * 10000) / 100,
      },
    ];
  }, [data]);

  const topCategoriesBar = useMemo(
    () => (data?.categoryBreakdown || []).slice(0, 8),
    [data]
  );

  const activeGlAccounts = useMemo(
    () => (data?.glAccounts || []).filter((a) => a.debit !== 0 || a.credit !== 0 || a.entryCount > 0),
    [data]
  );

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortOrder(sortOrder === "asc" ? "desc" : "asc");
    } else {
      setSortField(field);
      setSortOrder(field === "amount" || field === "date" ? "desc" : "asc");
    }
  };

  const getSortIcon = (field: SortField) => {
    if (sortField !== field) return <ArrowUpDown className="ml-1 h-3.5 w-3.5" />;
    return sortOrder === "asc" ? "↑" : "↓";
  };

  const hasActiveFilters =
    period !== "month" ||
    scope !== "all" ||
    categoryFilter !== "all" ||
    modeFilter !== "all" ||
    searchTerm.trim() !== "";

  const resetFilters = () => {
    setPeriod("month");
    setCustomStartDate("");
    setCustomEndDate("");
    setScope("all");
    setCategoryFilter("all");
    setModeFilter("all");
    setSearchTerm("");
    setDebouncedSearch("");
  };

  const getExportRows = () =>
    sortedTransactions.map((t) => [
      format(parseISO(t.date), "dd/MM/yyyy"),
      t.category,
      t.payee,
      formatModeLabel(t.mode),
      t.reference,
      t.description || "-",
      formatAmount(t.amount),
    ]);

  const handleExportExcel = () => {
    const headers = ["Date", "Category", "Payee / Vendor", "Mode", "Reference", "Description", "Amount"];
    const rows = getExportRows();
    const csvContent = [headers, ...rows]
      .map((row) =>
        row.map((cell) => `"${String(cell ?? "").replace(/"/g, '""')}"`).join(",")
      )
      .join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `expenses_detail_${new Date().toISOString().split("T")[0]}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const buildPrintAnalyticsHTML = () => {
    const k = data?.kpis;
    const trend = data?.monthlyTrend || [];
    const modes = data?.modeBreakdown || [];
    const topCats = topCategoriesBar;
    const opShare =
      k && k.totalExpenses > 0
        ? Math.round((k.operatingExpenses / k.totalExpenses) * 1000) / 10
        : 0;
    const vShare =
      k && k.totalExpenses > 0
        ? Math.round((k.vendorExpenses / k.totalExpenses) * 1000) / 10
        : 0;

    // 1. Monthly Trend stacked bar chart SVG
    const tW = 460;
    const tH = 165;
    const tPad = { top: 22, right: 12, bottom: 26, left: 46 };
    const tInnerW = tW - tPad.left - tPad.right;
    const tInnerH = tH - tPad.top - tPad.bottom;
    const maxTrend = Math.max(1, ...trend.map((d) => Number(d.total || 0)));
    const slotW = trend.length > 0 ? tInnerW / trend.length : tInnerW;
    const barW = Math.min(36, Math.max(8, slotW * 0.58));

    const trendSvg =
      trend.length === 0
        ? `<div style="font-size:11px;color:#94a3b8;padding:30px 0;text-align:center;">No trend data</div>`
        : `<svg viewBox="0 0 ${tW} ${tH}" style="width:100%;height:auto;display:block;">
            ${[0, 0.5, 1]
              .map((frac) => {
                const y = tPad.top + tInnerH - frac * tInnerH;
                const val = maxTrend * frac;
                return `<line x1="${tPad.left}" y1="${y}" x2="${tW - tPad.right}" y2="${y}" stroke="#e2e8f0" stroke-dasharray="3 3" />
                        <text x="${tPad.left - 6}" y="${y + 3}" text-anchor="end" font-size="8.5" fill="#64748b">${escapeHtml(
                  formatCompact(val)
                )}</text>`;
              })
              .join("")}
            ${trend
              .map((d, i) => {
                const cx = tPad.left + slotW * i + slotW / 2;
                const x = cx - barW / 2;
                const opH = (Number(d.operating || 0) / maxTrend) * tInnerH;
                const vH = (Number(d.vendor || 0) / maxTrend) * tInnerH;
                const opY = tPad.top + tInnerH - opH;
                const vY = opY - vH;
                const topY = Math.min(opY, vY);
                return `
                  <rect x="${x}" y="${opY}" width="${barW}" height="${opH}" fill="#f59e0b" />
                  <rect x="${x}" y="${vY}" width="${barW}" height="${vH}" fill="#2563eb" rx="2" />
                  <text x="${cx}" y="${Math.max(10, topY - 4)}" text-anchor="middle" font-size="8" font-weight="bold" fill="#0f172a">${escapeHtml(
                  formatCompact(d.total)
                )}</text>
                  <text x="${cx}" y="${tH - 8}" text-anchor="middle" font-size="8.5" fill="#475569">${escapeHtml(
                  d.month
                )}</text>
                `;
              })
              .join("")}
          </svg>
          <div style="display:flex;gap:12px;justify-content:center;font-size:9px;color:#475569;margin-top:4px;">
            <span><span style="display:inline-block;width:8px;height:8px;background:#f59e0b;border-radius:2px;margin-right:4px;"></span>Operating / Direct</span>
            <span><span style="display:inline-block;width:8px;height:8px;background:#2563eb;border-radius:2px;margin-right:4px;"></span>Vendor Payments</span>
          </div>`;

    // 2. Category Donut Pie SVG
    const slices = buildDonutSlices(pieData, 70, 70, 58, 34);
    const pieSvg =
      slices.length === 0
        ? `<div style="font-size:11px;color:#94a3b8;padding:30px 0;text-align:center;">No category data</div>`
        : `<div style="display:flex;align-items:center;gap:14px;">
            <svg viewBox="0 0 140 140" style="width:130px;height:130px;flex-shrink:0;">
              ${slices
                .map((s) => `<path d="${s.path}" fill="${s.color}" stroke="#ffffff" stroke-width="1" />`)
                .join("")}
              <text x="70" y="66" text-anchor="middle" font-size="8" fill="#64748b">TOTAL</text>
              <text x="70" y="79" text-anchor="middle" font-size="11" font-weight="bold" fill="#0f172a">${escapeHtml(
                formatCompact(k?.totalExpenses || 0)
              )}</text>
            </svg>
            <div style="flex:1;display:flex;flex-direction:column;gap:4px;font-size:9px;">
              ${slices
                .map(
                  (s) => `<div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                    <span style="display:flex;align-items:center;gap:5px;min-width:0;">
                      <span style="display:inline-block;width:7px;height:7px;border-radius:50%;background:${s.color};flex-shrink:0;"></span>
                      <span style="color:#334155;">${escapeHtml(s.name)}</span>
                    </span>
                    <span style="font-weight:700;color:#0f172a;white-space:nowrap;">${escapeHtml(
                      formatAmount(s.amount)
                    )} (${s.sharePct}%)</span>
                  </div>`
                )
                .join("")}
            </div>
          </div>`;

    // 3. Top Categories horizontal bars
    const maxCat = Math.max(1, ...topCats.map((c) => c.amount));
    const topCatsHtml =
      topCats.length === 0
        ? `<div style="font-size:10px;color:#94a3b8;">No category data</div>`
        : topCats
            .map((c) => {
              const pct = Math.max(2, (c.amount / maxCat) * 100);
              return `<div style="margin-bottom:5px;">
                <div style="display:flex;justify-content:space-between;font-size:9px;margin-bottom:2px;">
                  <span style="color:#334155;font-weight:600;">${escapeHtml(c.name)}</span>
                  <span style="color:#0f172a;font-weight:700;">${escapeHtml(formatAmount(c.amount))} (${c.sharePct}%)</span>
                </div>
                <div style="height:6px;background:#e2e8f0;border-radius:3px;overflow:hidden;">
                  <div style="height:100%;width:${pct}%;background:#10b981;border-radius:3px;"></div>
                </div>
              </div>`;
            })
            .join("");

    // 4. Payment Modes horizontal bars
    const maxMode = Math.max(1, ...modes.map((m) => m.amount));
    const modesHtml =
      modes.length === 0
        ? `<div style="font-size:10px;color:#94a3b8;">No payment mode data</div>`
        : modes
            .map((m) => {
              const pct = Math.max(2, (m.amount / maxMode) * 100);
              return `<div style="margin-bottom:5px;">
                <div style="display:flex;justify-content:space-between;font-size:9px;margin-bottom:2px;">
                  <span style="color:#334155;font-weight:600;">${escapeHtml(formatModeLabel(m.mode))} (${m.count} txns)</span>
                  <span style="color:#0f172a;font-weight:700;">${escapeHtml(formatAmount(m.amount))} (${m.sharePct}%)</span>
                </div>
                <div style="height:6px;background:#e2e8f0;border-radius:3px;overflow:hidden;">
                  <div style="height:100%;width:${pct}%;background:#8b5cf6;border-radius:3px;"></div>
                </div>
              </div>`;
            })
            .join("");

    return `
      <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-bottom:12px;">
        <div style="border:1px solid #fecdd3;background:#fff1f2;border-radius:6px;padding:8px 10px;">
          <div style="font-size:8.5px;font-weight:700;color:#be123c;text-transform:uppercase;">Total Expenses</div>
          <div style="font-size:15px;font-weight:700;color:#0f172a;margin-top:2px;">${escapeHtml(formatAmount(k?.totalExpenses || 0))}</div>
          <div style="font-size:8.5px;color:#64748b;margin-top:2px;">${k?.transactionCount || 0} transactions${k?.changePct !== null && k?.changePct !== undefined ? ` · ${k.changePct > 0 ? "+" : ""}${k.changePct}% vs prev` : ""}</div>
        </div>
        <div style="border:1px solid #fde68a;background:#fffbeb;border-radius:6px;padding:8px 10px;">
          <div style="font-size:8.5px;font-weight:700;color:#b45309;text-transform:uppercase;">Operating / Direct</div>
          <div style="font-size:15px;font-weight:700;color:#0f172a;margin-top:2px;">${escapeHtml(formatAmount(k?.operatingExpenses || 0))}</div>
          <div style="font-size:8.5px;color:#64748b;margin-top:2px;">${opShare}% of total</div>
        </div>
        <div style="border:1px solid #bfdbfe;background:#eff6ff;border-radius:6px;padding:8px 10px;">
          <div style="font-size:8.5px;font-weight:700;color:#1d4ed8;text-transform:uppercase;">Vendor Payments</div>
          <div style="font-size:15px;font-weight:700;color:#0f172a;margin-top:2px;">${escapeHtml(formatAmount(k?.vendorExpenses || 0))}</div>
          <div style="font-size:8.5px;color:#64748b;margin-top:2px;">${vShare}% of total</div>
        </div>
        <div style="border:1px solid #ddd6fe;background:#f5f3ff;border-radius:6px;padding:8px 10px;">
          <div style="font-size:8.5px;font-weight:700;color:#6d28d9;text-transform:uppercase;">Avg Expense / GL</div>
          <div style="font-size:15px;font-weight:700;color:#0f172a;margin-top:2px;">${escapeHtml(formatAmount(k?.averageExpense || 0))}</div>
          <div style="font-size:8.5px;color:#64748b;margin-top:2px;">GL: ${escapeHtml(formatAmount(k?.glTotalExpense || 0))}</div>
        </div>
      </div>

      <div style="display:grid;grid-template-columns:1.15fr 1fr;gap:10px;margin-bottom:10px;page-break-inside:avoid;">
        <div style="border:1px solid #e2e8f0;border-radius:6px;padding:10px;">
          <div style="font-size:11px;font-weight:700;color:#0f172a;margin-bottom:6px;">Monthly Expense Trend</div>
          ${trendSvg}
        </div>
        <div style="border:1px solid #e2e8f0;border-radius:6px;padding:10px;">
          <div style="font-size:11px;font-weight:700;color:#0f172a;margin-bottom:6px;">Expense Share by Category</div>
          ${pieSvg}
        </div>
      </div>

      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:12px;page-break-inside:avoid;">
        <div style="border:1px solid #e2e8f0;border-radius:6px;padding:10px;">
          <div style="font-size:11px;font-weight:700;color:#0f172a;margin-bottom:6px;">Top Categories</div>
          ${topCatsHtml}
        </div>
        <div style="border:1px solid #e2e8f0;border-radius:6px;padding:10px;">
          <div style="font-size:11px;font-weight:700;color:#0f172a;margin-bottom:6px;">Payment Modes</div>
          ${modesHtml}
        </div>
      </div>
    `;
  };

  const handleExportPrint = async () => {
    const headers = ["Date", "Category", "Payee / Vendor", "Mode", "Reference", "Description", "Amount"];
    await printReport({
      title: "Expenses Detail Report",
      headers,
      rows: getExportRows(),
      rightAlignColumns: [6],
      landscape: true,
      summaryItems: [
        { label: "Period", value: PERIOD_LABELS[period] },
        {
          label: "Filter",
          value:
            scope === "operating"
              ? "Operating / Direct"
              : scope === "vendor"
              ? "Vendor Payments"
              : "All Expenses",
        },
        { label: "Transactions", value: data?.kpis.transactionCount || 0 },
        { label: "Total Expenses", value: formatAmount(data?.kpis.totalExpenses || 0) },
      ],
      extraBodyHTML: buildPrintAnalyticsHTML(),
    });
  };

  const handleExportPDF = async () => {
    setIsGeneratingPDF(true);
    try {
      const { Document, Page, Text, View, StyleSheet, Svg, G, Path, Rect, Line: PdfLine, pdf } =
        await import("@react-pdf/renderer");
      const k = data?.kpis;
      const trend = data?.monthlyTrend || [];
      const modes = data?.modeBreakdown || [];
      const topCats = topCategoriesBar;
      const opShare =
        k && k.totalExpenses > 0
          ? Math.round((k.operatingExpenses / k.totalExpenses) * 1000) / 10
          : 0;
      const vShare =
        k && k.totalExpenses > 0
          ? Math.round((k.vendorExpenses / k.totalExpenses) * 1000) / 10
          : 0;

      const headers = ["Date", "Category", "Payee", "Mode", "Reference", "Amount"];
      const rows = sortedTransactions.map((t) => [
        format(parseISO(t.date), "dd/MM/yyyy"),
        t.category,
        t.payee,
        formatModeLabel(t.mode),
        t.reference,
        formatAmount(t.amount),
      ]);

      // Donut geometry for PDF SVG
      const pdfSlices = buildDonutSlices(pieData, 60, 60, 50, 29);

      // Trend chart geometry for PDF SVG
      const tW = 390;
      const tH = 128;
      const tPadL = 36;
      const tPadR = 10;
      const tPadT = 16;
      const tPadB = 20;
      const tInnerW = tW - tPadL - tPadR;
      const tInnerH = tH - tPadT - tPadB;
      const maxTrend = Math.max(1, ...trend.map((d) => Number(d.total || 0)));
      const slotW = trend.length > 0 ? tInnerW / trend.length : tInnerW;
      const barW = Math.min(28, Math.max(6, slotW * 0.56));

      const maxCat = Math.max(1, ...topCats.map((c) => c.amount));
      const maxMode = Math.max(1, ...modes.map((m) => m.amount));

      const styles = StyleSheet.create({
        page: { flexDirection: "column", backgroundColor: "#ffffff", padding: 24, fontFamily: "Helvetica" },
        kpiRow: { flexDirection: "row", gap: 8, marginBottom: 10 },
        kpiCard: { flex: 1, borderWidth: 1, borderRadius: 5, padding: 8 },
        kpiLabel: { fontSize: 6.5, fontWeight: "bold", textTransform: "uppercase" },
        kpiValue: { fontSize: 13, fontWeight: "bold", color: "#0f172a", marginTop: 2 },
        kpiSub: { fontSize: 6.5, color: "#64748b", marginTop: 2 },
        chartRow: { flexDirection: "row", gap: 8, marginBottom: 10 },
        chartBox: { flex: 1, borderWidth: 1, borderColor: "#e2e8f0", borderRadius: 5, padding: 8 },
        chartTitle: { fontSize: 9, fontWeight: "bold", color: "#0f172a", marginBottom: 6 },
        legendRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 3 },
        table: { width: "auto", borderStyle: "solid", borderWidth: 1, borderColor: "#cbd5e1" },
        row: { flexDirection: "row" },
        colHeader: { width: "16.66%", borderRightWidth: 1, borderColor: "#334155", backgroundColor: "#1e293b", padding: 5 },
        col: { width: "16.66%", borderRightWidth: 1, borderTopWidth: 1, borderColor: "#e2e8f0", padding: 4 },
        headerText: { fontSize: 7.5, fontWeight: "bold", color: "#ffffff" },
        cellText: { fontSize: 7, color: "#1e293b" },
      });

      const PdfDoc = () => (
        <Document>
          <Page size="A4" orientation="landscape" style={styles.page}>
            <Text style={{ fontSize: 16, fontWeight: "bold", color: "#0f172a", marginBottom: 2 }}>
              Expenses Detail Report
            </Text>
            <Text style={{ fontSize: 8, color: "#64748b", marginBottom: 10 }}>
              Period: {PERIOD_LABELS[period]} | Generated:{" "}
              {new Date().toLocaleDateString("en-GB")} | Transactions: {k?.transactionCount || 0}
            </Text>

            {/* KPI Cards */}
            <View style={styles.kpiRow}>
              <View style={[styles.kpiCard, { borderColor: "#fecdd3", backgroundColor: "#fff1f2" }]}>
                <Text style={[styles.kpiLabel, { color: "#be123c" }]}>Total Expenses</Text>
                <Text style={styles.kpiValue}>{formatAmount(k?.totalExpenses || 0)}</Text>
                <Text style={styles.kpiSub}>
                  {k?.transactionCount || 0} txns
                  {k?.changePct !== null && k?.changePct !== undefined
                    ? ` · ${k.changePct > 0 ? "+" : ""}${k.changePct}% vs prev`
                    : ""}
                </Text>
              </View>
              <View style={[styles.kpiCard, { borderColor: "#fde68a", backgroundColor: "#fffbeb" }]}>
                <Text style={[styles.kpiLabel, { color: "#b45309" }]}>Operating / Direct</Text>
                <Text style={styles.kpiValue}>{formatAmount(k?.operatingExpenses || 0)}</Text>
                <Text style={styles.kpiSub}>{opShare}% of total</Text>
              </View>
              <View style={[styles.kpiCard, { borderColor: "#bfdbfe", backgroundColor: "#eff6ff" }]}>
                <Text style={[styles.kpiLabel, { color: "#1d4ed8" }]}>Vendor Payments</Text>
                <Text style={styles.kpiValue}>{formatAmount(k?.vendorExpenses || 0)}</Text>
                <Text style={styles.kpiSub}>{vShare}% of total</Text>
              </View>
              <View style={[styles.kpiCard, { borderColor: "#ddd6fe", backgroundColor: "#f5f3ff" }]}>
                <Text style={[styles.kpiLabel, { color: "#6d28d9" }]}>Avg Expense / GL</Text>
                <Text style={styles.kpiValue}>{formatAmount(k?.averageExpense || 0)}</Text>
                <Text style={styles.kpiSub}>GL: {formatAmount(k?.glTotalExpense || 0)}</Text>
              </View>
            </View>

            {/* Charts Row 1: Trend + Donut Pie */}
            <View style={styles.chartRow}>
              <View style={[styles.chartBox, { flex: 1.2 }]}>
                <Text style={styles.chartTitle}>Monthly Expense Trend</Text>
                {trend.length === 0 ? (
                  <Text style={{ fontSize: 8, color: "#94a3b8" }}>No trend data</Text>
                ) : (
                  <>
                    <Svg width={tW} height={tH} viewBox={`0 0 ${tW} ${tH}`}>
                      {[0, 0.5, 1].map((frac) => {
                        const y = tPadT + tInnerH - frac * tInnerH;
                        return (
                          <PdfLine
                            key={frac}
                            x1={tPadL}
                            y1={y}
                            x2={tW - tPadR}
                            y2={y}
                            stroke="#e2e8f0"
                            strokeWidth={0.75}
                          />
                        );
                      })}
                      {trend.map((d, i) => {
                        const cx = tPadL + slotW * i + slotW / 2;
                        const x = cx - barW / 2;
                        const opH = (Number(d.operating || 0) / maxTrend) * tInnerH;
                        const vH = (Number(d.vendor || 0) / maxTrend) * tInnerH;
                        const opY = tPadT + tInnerH - opH;
                        const vY = opY - vH;
                        return (
                          <G key={d.monthKey}>
                            <Rect x={x} y={opY} width={barW} height={opH} fill="#f59e0b" />
                            <Rect x={x} y={vY} width={barW} height={vH} fill="#2563eb" />
                          </G>
                        );
                      })}
                    </Svg>
                    <View style={{ flexDirection: "row", justifyContent: "space-around", marginTop: 2 }}>
                      {trend.map((d) => (
                        <Text key={d.monthKey} style={{ fontSize: 6.5, color: "#475569" }}>
                          {d.month}: {formatCompact(d.total)}
                        </Text>
                      ))}
                    </View>
                    <View style={{ flexDirection: "row", justifyContent: "center", gap: 10, marginTop: 4 }}>
                      <Text style={{ fontSize: 6.5, color: "#b45309" }}>■ Operating / Direct</Text>
                      <Text style={{ fontSize: 6.5, color: "#1d4ed8" }}>■ Vendor Payments</Text>
                    </View>
                  </>
                )}
              </View>

              <View style={styles.chartBox}>
                <Text style={styles.chartTitle}>Expense Share by Category</Text>
                {pdfSlices.length === 0 ? (
                  <Text style={{ fontSize: 8, color: "#94a3b8" }}>No category data</Text>
                ) : (
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                    <Svg width={120} height={120} viewBox="0 0 120 120">
                      {pdfSlices.map((s) => (
                        <Path key={s.name} d={s.path} fill={s.color} stroke="#ffffff" strokeWidth={1} />
                      ))}
                    </Svg>
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 7, color: "#64748b", marginBottom: 4 }}>
                        Total: {formatAmount(k?.totalExpenses || 0)}
                      </Text>
                      {pdfSlices.map((s) => (
                        <View key={s.name} style={styles.legendRow}>
                          <View style={{ flexDirection: "row", alignItems: "center", gap: 3 }}>
                            <View
                              style={{
                                width: 6,
                                height: 6,
                                borderRadius: 3,
                                backgroundColor: s.color,
                              }}
                            />
                            <Text style={{ fontSize: 6.5, color: "#334155" }}>
                              {s.name.length > 18 ? `${s.name.slice(0, 17)}…` : s.name}
                            </Text>
                          </View>
                          <Text style={{ fontSize: 6.5, fontWeight: "bold", color: "#0f172a" }}>
                            {formatAmount(s.amount)} ({s.sharePct}%)
                          </Text>
                        </View>
                      ))}
                    </View>
                  </View>
                )}
              </View>
            </View>

            {/* Charts Row 2: Top Categories + Payment Modes */}
            <View style={styles.chartRow}>
              <View style={styles.chartBox}>
                <Text style={styles.chartTitle}>Top Categories</Text>
                {topCats.length === 0 ? (
                  <Text style={{ fontSize: 7.5, color: "#94a3b8" }}>No categories</Text>
                ) : (
                  topCats.map((c) => (
                    <View key={c.name} style={{ marginBottom: 4 }}>
                      <View style={{ flexDirection: "row", justifyContent: "space-between", marginBottom: 1.5 }}>
                        <Text style={{ fontSize: 6.8, color: "#334155" }}>{c.name}</Text>
                        <Text style={{ fontSize: 6.8, fontWeight: "bold", color: "#0f172a" }}>
                          {formatAmount(c.amount)} ({c.sharePct}%)
                        </Text>
                      </View>
                      <View style={{ height: 5, backgroundColor: "#e2e8f0", borderRadius: 2 }}>
                        <View
                          style={{
                            height: 5,
                            width: `${Math.max(2, (c.amount / maxCat) * 100)}%`,
                            backgroundColor: "#10b981",
                            borderRadius: 2,
                          }}
                        />
                      </View>
                    </View>
                  ))
                )}
              </View>

              <View style={styles.chartBox}>
                <Text style={styles.chartTitle}>Payment Modes</Text>
                {modes.length === 0 ? (
                  <Text style={{ fontSize: 7.5, color: "#94a3b8" }}>No payment mode data</Text>
                ) : (
                  modes.map((m) => (
                    <View key={m.mode} style={{ marginBottom: 4 }}>
                      <View style={{ flexDirection: "row", justifyContent: "space-between", marginBottom: 1.5 }}>
                        <Text style={{ fontSize: 6.8, color: "#334155" }}>
                          {formatModeLabel(m.mode)} ({m.count} txns)
                        </Text>
                        <Text style={{ fontSize: 6.8, fontWeight: "bold", color: "#0f172a" }}>
                          {formatAmount(m.amount)} ({m.sharePct}%)
                        </Text>
                      </View>
                      <View style={{ height: 5, backgroundColor: "#e2e8f0", borderRadius: 2 }}>
                        <View
                          style={{
                            height: 5,
                            width: `${Math.max(2, (m.amount / maxMode) * 100)}%`,
                            backgroundColor: "#8b5cf6",
                            borderRadius: 2,
                          }}
                        />
                      </View>
                    </View>
                  ))
                )}
              </View>
            </View>

            {/* Transactions Table */}
            <Text style={{ fontSize: 9.5, fontWeight: "bold", color: "#0f172a", marginBottom: 4 }}>
              Expense Transactions ({rows.length})
            </Text>
            <View style={styles.table}>
              <View style={styles.row} fixed>
                {headers.map((h) => (
                  <View key={h} style={styles.colHeader}>
                    <Text style={[styles.headerText, h === "Amount" ? { textAlign: "right" } : {}]}>
                      {h}
                    </Text>
                  </View>
                ))}
              </View>
              {rows.map((row, idx) => (
                <View key={idx} style={styles.row} wrap={false}>
                  {row.map((cell, ci) => (
                    <View key={ci} style={styles.col}>
                      <Text style={[styles.cellText, ci === 5 ? { textAlign: "right" } : {}]}>
                        {String(cell || "-")}
                      </Text>
                    </View>
                  ))}
                </View>
              ))}
            </View>
          </Page>
        </Document>
      );

      const blob = await pdf(<PdfDoc />).toBlob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `expenses_detail_${new Date().toISOString().split("T")[0]}.pdf`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (err: any) {
      console.error("PDF generation error:", err);
      alert(`Error generating PDF: ${err?.message || "Unknown error"}`);
    } finally {
      setIsGeneratingPDF(false);
    }
  };

  const kpis = data?.kpis;
  const operatingShare =
    kpis && kpis.totalExpenses > 0
      ? Math.round((kpis.operatingExpenses / kpis.totalExpenses) * 1000) / 10
      : 0;
  const vendorShare =
    kpis && kpis.totalExpenses > 0
      ? Math.round((kpis.vendorExpenses / kpis.totalExpenses) * 1000) / 10
      : 0;

  return (
    <div className="w-full min-h-full p-3 sm:p-4 lg:p-5 bg-white dark:bg-zinc-900 space-y-4">
      {/* Header with KPI cards beside title */}
      <div className="flex flex-col xl:flex-row justify-between items-start xl:items-center gap-3">
        <div className="min-w-0">
          <h2 className="text-2xl sm:text-3xl font-bold text-gray-800 dark:text-white flex items-center gap-2.5 whitespace-nowrap">
            <ReportBackButton />
            <Receipt className="w-7 sm:w-8 h-7 sm:h-8 text-rose-600 shrink-0" />
            Expenses Detail Report
          </h2>
          <p className="text-gray-600 dark:text-gray-400 mt-1 text-xs sm:text-sm">
            Detailed expense breakdown, spending trends, category analytics, and GL account totals
          </p>
          <p className="text-xs text-blue-600 dark:text-blue-400 mt-0.5 font-medium">
            {PERIOD_LABELS[period]}
            {scope === "operating"
              ? " · Operating / Direct Expenses"
              : scope === "vendor"
              ? " · Vendor Payments"
              : " · All Expenses"}
            {categoryFilter !== "all" ? ` · ${categoryFilter}` : ""}
            {modeFilter !== "all" ? ` · ${formatModeLabel(modeFilter)}` : ""}
          </p>
        </div>

        {/* KPI Cards directly in front of title */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 w-full xl:w-auto xl:shrink-0">
          <div className="rounded-xl border border-rose-200/70 dark:border-rose-900/40 bg-gradient-to-br from-rose-50/80 to-white dark:from-rose-950/25 dark:to-zinc-900 px-3 py-2.5 min-w-[148px]">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-rose-700/80 dark:text-rose-300">
                Total Expenses
              </p>
              <TrendingDown className="w-3.5 h-3.5 text-rose-600 dark:text-rose-300 shrink-0" />
            </div>
            <p className="text-base sm:text-lg font-bold text-slate-900 dark:text-white mt-0.5 tabular-nums leading-tight">
              {loading ? "—" : formatAmount(kpis?.totalExpenses || 0)}
            </p>
            <div className="mt-0.5 flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-400 gap-1">
              <span>{kpis?.transactionCount || 0} txns</span>
              {kpis?.changePct !== null && kpis?.changePct !== undefined && (
                <span
                  className={`inline-flex items-center font-semibold ${
                    kpis.changePct > 0
                      ? "text-rose-600 dark:text-rose-400"
                      : "text-emerald-600 dark:text-emerald-400"
                  }`}
                >
                  {kpis.changePct > 0 ? (
                    <ArrowUpRight className="w-3 h-3" />
                  ) : (
                    <ArrowDownRight className="w-3 h-3" />
                  )}
                  {Math.abs(kpis.changePct)}%
                </span>
              )}
            </div>
          </div>

          <div className="rounded-xl border border-amber-200/70 dark:border-amber-900/40 bg-gradient-to-br from-amber-50/80 to-white dark:from-amber-950/25 dark:to-zinc-900 px-3 py-2.5 min-w-[140px]">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-amber-700/80 dark:text-amber-300">
                Operating
              </p>
              <Wallet className="w-3.5 h-3.5 text-amber-600 dark:text-amber-300 shrink-0" />
            </div>
            <p className="text-base sm:text-lg font-bold text-slate-900 dark:text-white mt-0.5 tabular-nums leading-tight">
              {loading ? "—" : formatAmount(kpis?.operatingExpenses || 0)}
            </p>
            <p className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">
              {operatingShare}% of total
            </p>
          </div>

          <div className="rounded-xl border border-blue-200/70 dark:border-blue-900/40 bg-gradient-to-br from-blue-50/80 to-white dark:from-blue-950/25 dark:to-zinc-900 px-3 py-2.5 min-w-[148px]">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-blue-700/80 dark:text-blue-300">
                Vendor Payments
              </p>
              <Building2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-300 shrink-0" />
            </div>
            <p className="text-base sm:text-lg font-bold text-slate-900 dark:text-white mt-0.5 tabular-nums leading-tight">
              {loading ? "—" : formatAmount(kpis?.vendorExpenses || 0)}
            </p>
            <p className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">
              {vendorShare}% of total
            </p>
          </div>

          <div className="rounded-xl border border-violet-200/70 dark:border-violet-900/40 bg-gradient-to-br from-violet-50/80 to-white dark:from-violet-950/25 dark:to-zinc-900 px-3 py-2.5 min-w-[148px]">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-violet-700/80 dark:text-violet-300">
                Avg / GL Total
              </p>
              <Layers className="w-3.5 h-3.5 text-violet-600 dark:text-violet-300 shrink-0" />
            </div>
            <p className="text-base sm:text-lg font-bold text-slate-900 dark:text-white mt-0.5 tabular-nums leading-tight">
              {loading ? "—" : formatAmount(kpis?.averageExpense || 0)}
            </p>
            <p className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400 tabular-nums truncate">
              GL: {formatCompact(kpis?.glTotalExpense || 0)}
            </p>
          </div>
        </div>
      </div>

      {/* Filters, Refresh & Export — single row without border */}
      <div className="flex flex-wrap xl:flex-nowrap items-center gap-2">
        <div className="relative flex-1 min-w-[180px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 w-4 h-4" />
          <Input
            placeholder="Search category, vendor, reference, description..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="pl-9 h-9 text-xs sm:text-sm rounded-lg bg-white dark:bg-zinc-900"
          />
        </div>

        <Select value={period} onValueChange={(v) => setPeriod(v as PeriodOption)}>
          <SelectTrigger className="w-[140px] h-9 text-xs bg-white dark:bg-zinc-900 shrink-0">
            <Calendar className="w-3.5 h-3.5 mr-1 text-slate-400" />
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Time</SelectItem>
            <SelectItem value="month">This Month</SelectItem>
            <SelectItem value="last3month">Last 3 Months</SelectItem>
            <SelectItem value="last6month">Last 6 Months</SelectItem>
            <SelectItem value="last12month">Last 12 Months</SelectItem>
            <SelectItem value="financialyear">Financial Year</SelectItem>
            <SelectItem value="custom">Custom Range</SelectItem>
          </SelectContent>
        </Select>

        {period === "custom" && (
          <>
            <Input
              type="date"
              value={customStartDate}
              onChange={(e) => setCustomStartDate(e.target.value)}
              className="w-[132px] h-9 text-xs bg-white dark:bg-zinc-900 shrink-0"
            />
            <Input
              type="date"
              value={customEndDate}
              onChange={(e) => setCustomEndDate(e.target.value)}
              className="w-[132px] h-9 text-xs bg-white dark:bg-zinc-900 shrink-0"
            />
          </>
        )}

        <Select value={scope} onValueChange={(v) => setScope(v as ScopeOption)}>
          <SelectTrigger className="w-[140px] h-9 text-xs bg-white dark:bg-zinc-900 shrink-0">
            <SelectValue placeholder="Expense Type" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Expenses</SelectItem>
            <SelectItem value="operating">Operating / Direct</SelectItem>
            <SelectItem value="vendor">Vendor Payments</SelectItem>
          </SelectContent>
        </Select>

        <Select value={categoryFilter} onValueChange={setCategoryFilter}>
          <SelectTrigger className="w-[140px] h-9 text-xs bg-white dark:bg-zinc-900 shrink-0">
            <SelectValue placeholder="Category" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Categories</SelectItem>
            {(data?.filterOptions.categories || []).map((cat) => (
              <SelectItem key={cat} value={cat}>
                {cat}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={modeFilter} onValueChange={setModeFilter}>
          <SelectTrigger className="w-[125px] h-9 text-xs bg-white dark:bg-zinc-900 shrink-0">
            <SelectValue placeholder="Payment Mode" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Modes</SelectItem>
            {(data?.filterOptions.modes || []).map((mode) => (
              <SelectItem key={mode} value={mode}>
                {formatModeLabel(mode)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        {hasActiveFilters && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={resetFilters}
            className="h-9 text-xs gap-1 text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer shrink-0 px-2"
          >
            <X className="w-3.5 h-3.5" />
            Reset
          </Button>
        )}

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={fetchReport}
          disabled={loading}
          title="Refresh"
          className="h-9 w-9 p-0 justify-center shrink-0 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
        </Button>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button className="h-9 w-[100px] justify-between bg-white text-gray-800 hover:bg-gray-100 border border-gray-300 dark:bg-gray-800 dark:text-gray-200 dark:border-gray-600 dark:hover:bg-gray-700 text-xs font-semibold shrink-0">
              Export
              <Upload className="ml-1.5 h-3.5 w-3.5" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-[120px]">
            <DropdownMenuItem onClick={handleExportExcel} className="flex items-center gap-2 text-xs">
              <Table className="w-3.5 h-3.5" />
              Excel
            </DropdownMenuItem>
            <DropdownMenuItem onClick={handleExportPrint} className="flex items-center gap-2 text-xs">
              <Printer className="w-3.5 h-3.5" />
              Print
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={handleExportPDF}
              disabled={isGeneratingPDF}
              className="flex items-center gap-2 text-xs"
            >
              <FileText className="w-3.5 h-3.5" />
              {isGeneratingPDF ? "Generating..." : "PDF"}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {error && (
        <Card className="border-red-200 dark:border-red-900 bg-red-50/70 dark:bg-red-950/20">
          <CardContent className="p-4 text-sm text-red-700 dark:text-red-300">{error}</CardContent>
        </Card>
      )}

      {/* Charts Row 1: Monthly Trend + Category Donut */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <Card className="xl:col-span-2 rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-xs py-4 gap-2">
          <CardHeader className="pb-1">
            <CardTitle className="text-base font-bold flex items-center gap-2 text-slate-800 dark:text-white">
              <BarChart3 className="w-4.5 h-4.5 text-blue-600" />
              Monthly Expense Trend
            </CardTitle>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Operating / direct expenses vs. vendor payments with total spend line
            </p>
          </CardHeader>
          <CardContent className="pt-1">
            {loading ? (
              <div className="h-[320px] xl:h-[calc(100vh-395px)] min-h-[290px] max-h-[500px] flex items-center justify-center text-sm text-slate-400">
                Loading chart...
              </div>
            ) : (data?.monthlyTrend || []).length === 0 ? (
              <div className="h-[320px] xl:h-[calc(100vh-395px)] min-h-[290px] max-h-[500px] flex items-center justify-center text-sm text-slate-400">
                No trend data for the selected filters.
              </div>
            ) : (
              <div className="h-[320px] xl:h-[calc(100vh-395px)] min-h-[290px] max-h-[500px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={data?.monthlyTrend || []} margin={{ top: 24, right: 16, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" className="dark:opacity-20" />
                    <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                    <YAxis tickFormatter={formatCompact} tick={{ fontSize: 11 }} width={52} />
                    <Tooltip
                      formatter={(value: any, name: any) => [formatAmount(Number(value || 0)), name]}
                      contentStyle={{
                        borderRadius: "10px",
                        border: "1px solid #e2e8f0",
                        fontSize: "12px",
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: "12px" }} />
                    <Bar
                      dataKey="operating"
                      name="Operating / Direct"
                      stackId="exp"
                      fill="#f59e0b"
                      radius={[0, 0, 0, 0]}
                    />
                    <Bar
                      dataKey="vendor"
                      name="Vendor Payments"
                      stackId="exp"
                      fill="#2563eb"
                      radius={[4, 4, 0, 0]}
                    />
                    <Line
                      type="monotone"
                      dataKey="total"
                      name="Total"
                      stroke="#e11d48"
                      strokeWidth={2}
                      dot={{ r: 3 }}
                    >
                      <LabelList
                        dataKey="total"
                        position="top"
                        offset={8}
                        formatter={(v: any) => formatCompact(Number(v || 0))}
                        style={{ fontSize: 11, fontWeight: 700, fill: "#be123c" }}
                      />
                    </Line>
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-xs py-4 gap-2">
          <CardHeader className="pb-1">
            <CardTitle className="text-base font-bold flex items-center gap-2 text-slate-800 dark:text-white">
              <PieChartIcon className="w-4.5 h-4.5 text-rose-600" />
              Expense Share by Category
            </CardTitle>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Percentage distribution across categories
            </p>
          </CardHeader>
          <CardContent className="pt-1">
            {loading ? (
              <div className="h-[320px] xl:h-[calc(100vh-395px)] min-h-[290px] max-h-[500px] flex items-center justify-center text-sm text-slate-400">
                Loading chart...
              </div>
            ) : pieData.length === 0 ? (
              <div className="h-[320px] xl:h-[calc(100vh-395px)] min-h-[290px] max-h-[500px] flex items-center justify-center text-sm text-slate-400">
                No category data available.
              </div>
            ) : (
              <div className="flex flex-col h-[320px] xl:h-[calc(100vh-395px)] min-h-[290px] max-h-[500px]">
                <div className="h-[210px] shrink-0 w-full relative">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={pieData}
                        dataKey="amount"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius={56}
                        outerRadius={86}
                        paddingAngle={2}
                        label={({ percent }: any) =>
                          percent >= 0.06 ? `${Math.round(percent * 100)}%` : ""
                        }
                        labelLine={false}
                      >
                        {pieData.map((entry, idx) => (
                          <Cell key={entry.name} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip
                        formatter={(value: any, _name: any, item: any) => [
                          `${formatAmount(Number(value || 0))} (${item?.payload?.sharePct ?? 0}%)`,
                          item?.payload?.name || "Category",
                        ]}
                        contentStyle={{
                          borderRadius: "10px",
                          border: "1px solid #e2e8f0",
                          fontSize: "12px",
                        }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                    <span className="text-[9px] font-semibold uppercase tracking-wider text-slate-400">
                      Total
                    </span>
                    <span className="text-sm font-bold text-slate-900 dark:text-white tabular-nums">
                      {formatCompact(kpis?.totalExpenses || 0)}
                    </span>
                  </div>
                </div>
                <div className="space-y-1.5 flex-1 min-h-0 overflow-y-auto pt-2 text-[11px]">
                  {pieData.map((item, idx) => (
                    <div key={item.name} className="flex items-center justify-between gap-2 min-w-0">
                      <span className="flex items-center gap-1.5 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: CHART_COLORS[idx % CHART_COLORS.length] }}
                        />
                        <span className="truncate text-slate-700 dark:text-slate-300">{item.name}</span>
                      </span>
                      <span className="font-semibold text-slate-900 dark:text-white shrink-0 tabular-nums">
                        {formatAmount(item.amount)}{" "}
                        <span className="text-slate-400 font-medium">({item.sharePct}%)</span>
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Charts Row 2: Top Categories Bar + Payment Modes + Top Payees */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-xs">
          <CardHeader className="pb-2">
            <CardTitle className="text-base font-bold flex items-center gap-2 text-slate-800 dark:text-white">
              <BarChart3 className="w-4.5 h-4.5 text-emerald-600" />
              Top Categories
            </CardTitle>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Highest spending categories ranked
            </p>
          </CardHeader>
          <CardContent className="pt-2">
            {loading ? (
              <div className="h-[250px] flex items-center justify-center text-sm text-slate-400">
                Loading...
              </div>
            ) : topCategoriesBar.length === 0 ? (
              <div className="h-[250px] flex items-center justify-center text-sm text-slate-400">
                No expense categories found.
              </div>
            ) : (
              <div className="h-[250px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={topCategoriesBar}
                    layout="vertical"
                    margin={{ top: 4, right: 56, left: 4, bottom: 4 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" className="dark:opacity-20" />
                    <XAxis type="number" tickFormatter={formatCompact} tick={{ fontSize: 10 }} />
                    <YAxis
                      type="category"
                      dataKey="name"
                      width={96}
                      tick={{ fontSize: 10 }}
                      tickFormatter={(v: string) => (v.length > 13 ? `${v.slice(0, 12)}…` : v)}
                    />
                    <Tooltip
                      formatter={(value: any) => [formatAmount(Number(value || 0)), "Amount"]}
                      contentStyle={{ borderRadius: "10px", fontSize: "12px" }}
                    />
                    <Bar dataKey="amount" fill="#10b981" radius={[0, 4, 4, 0]}>
                      <LabelList
                        dataKey="amount"
                        position="right"
                        formatter={(v: any) => formatCompact(Number(v || 0))}
                        style={{ fontSize: 10, fontWeight: 700, fill: "#047857" }}
                      />
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-xs">
          <CardHeader className="pb-2">
            <CardTitle className="text-base font-bold flex items-center gap-2 text-slate-800 dark:text-white">
              <CreditCard className="w-4.5 h-4.5 text-violet-600" />
              Payment Modes
            </CardTitle>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              How expenses were paid
            </p>
          </CardHeader>
          <CardContent className="pt-2">
            {loading ? (
              <div className="h-[250px] flex items-center justify-center text-sm text-slate-400">
                Loading...
              </div>
            ) : (data?.modeBreakdown || []).length === 0 ? (
              <div className="h-[250px] flex items-center justify-center text-sm text-slate-400">
                No payment mode data.
              </div>
            ) : (
              <div className="h-[250px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={(data?.modeBreakdown || []).map((m) => ({
                      ...m,
                      label: formatModeLabel(m.mode),
                    }))}
                    margin={{ top: 22, right: 12, left: 0, bottom: 8 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" className="dark:opacity-20" />
                    <XAxis dataKey="label" tick={{ fontSize: 10 }} />
                    <YAxis tickFormatter={formatCompact} tick={{ fontSize: 10 }} width={48} />
                    <Tooltip
                      formatter={(value: any, _name: any, item: any) => [
                        `${formatAmount(Number(value || 0))} (${item?.payload?.count ?? 0} txns)`,
                        "Spent",
                      ]}
                      contentStyle={{ borderRadius: "10px", fontSize: "12px" }}
                    />
                    <Bar dataKey="amount" fill="#8b5cf6" radius={[4, 4, 0, 0]}>
                      <LabelList
                        dataKey="amount"
                        position="top"
                        formatter={(v: any) => formatCompact(Number(v || 0))}
                        style={{ fontSize: 10, fontWeight: 700, fill: "#6d28d9" }}
                      />
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-xs">
          <CardHeader className="pb-2">
            <CardTitle className="text-base font-bold flex items-center gap-2 text-slate-800 dark:text-white">
              <Building2 className="w-4.5 h-4.5 text-amber-600" />
              Top Payees &amp; Vendors
            </CardTitle>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Largest recipients of expense outflows
            </p>
          </CardHeader>
          <CardContent className="pt-2">
            {loading ? (
              <div className="h-[250px] flex items-center justify-center text-sm text-slate-400">
                Loading...
              </div>
            ) : (data?.topPayees || []).length === 0 ? (
              <div className="h-[250px] flex items-center justify-center text-sm text-slate-400">
                No payees found.
              </div>
            ) : (
              <div className="space-y-3 h-[250px] overflow-y-auto pr-1">
                {(data?.topPayees || []).map((payee, idx) => (
                  <div key={`${payee.type}-${payee.name}-${idx}`} className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                          {payee.name}
                        </span>
                        <span
                          className={`text-[10px] px-1.5 py-0.5 rounded-full font-medium shrink-0 ${
                            payee.type === "Vendor"
                              ? "bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300"
                              : "bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300"
                          }`}
                        >
                          {payee.type}
                        </span>
                      </div>
                      <span className="font-bold text-slate-900 dark:text-white tabular-nums shrink-0">
                        {formatAmount(payee.amount)}
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-zinc-800 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          payee.type === "Vendor" ? "bg-blue-500" : "bg-amber-500"
                        }`}
                        style={{ width: `${Math.min(100, Math.max(2, payee.sharePct))}%` }}
                      />
                    </div>
                    <div className="flex justify-between text-[10px] text-slate-400">
                      <span>{payee.count} transactions</span>
                      <span>{payee.sharePct}% share</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Detailed Tables */}
      <Tabs
        value={activeTab}
        onValueChange={(v) => setActiveTab(v === "gl" ? "gl" : "transactions")}
        className="space-y-3"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <TabsList className="h-9 bg-slate-100 dark:bg-zinc-800 p-1 rounded-lg">
            <TabsTrigger value="transactions" className="text-xs font-semibold px-3.5 cursor-pointer">
              Expense Transactions ({sortedTransactions.length})
            </TabsTrigger>
            <TabsTrigger value="gl" className="text-xs font-semibold px-3.5 cursor-pointer">
              GL Expense Accounts ({activeGlAccounts.length})
            </TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="transactions" className="mt-0 space-y-3">
          <Card className="rounded-2xl border border-blue-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-xs overflow-hidden min-w-0 w-full">
            <CardContent className="p-0 overflow-x-auto min-w-0">
              {loading ? (
                <div className="text-center py-10 text-sm text-slate-500">Loading...</div>
              ) : sortedTransactions.length === 0 ? (
                <div className="text-center py-10 text-sm text-slate-400">
                  No expense transactions found for the selected filters.
                </div>
              ) : (
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 dark:bg-zinc-950 border-b border-blue-100 dark:border-zinc-800 text-slate-600 dark:text-slate-300">
                    <tr>
                      <th className="py-2.5 px-3 font-bold whitespace-nowrap">
                        <button
                          onClick={() => handleSort("date")}
                          className="inline-flex items-center hover:text-[#0057FF] cursor-pointer"
                        >
                          Date {getSortIcon("date")}
                        </button>
                      </th>
                      <th className="py-2.5 px-3 font-bold whitespace-nowrap">
                        <button
                          onClick={() => handleSort("category")}
                          className="inline-flex items-center hover:text-[#0057FF] cursor-pointer"
                        >
                          Category {getSortIcon("category")}
                        </button>
                      </th>
                      <th className="py-2.5 px-3 font-bold whitespace-nowrap">
                        <button
                          onClick={() => handleSort("payee")}
                          className="inline-flex items-center hover:text-[#0057FF] cursor-pointer"
                        >
                          Payee / Vendor {getSortIcon("payee")}
                        </button>
                      </th>
                      <th className="py-2.5 px-3 font-bold whitespace-nowrap">Type</th>
                      <th className="py-2.5 px-3 font-bold whitespace-nowrap">
                        <button
                          onClick={() => handleSort("mode")}
                          className="inline-flex items-center hover:text-[#0057FF] cursor-pointer"
                        >
                          Mode {getSortIcon("mode")}
                        </button>
                      </th>
                      <th className="py-2.5 px-3 font-bold whitespace-nowrap">Reference</th>
                      <th className="py-2.5 px-3 font-bold">Description</th>
                      <th className="py-2.5 px-3 text-right font-bold whitespace-nowrap">
                        <button
                          onClick={() => handleSort("amount")}
                          className="inline-flex items-center ml-auto hover:text-[#0057FF] cursor-pointer"
                        >
                          Amount {getSortIcon("amount")}
                        </button>
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-blue-100/70 dark:divide-zinc-800 text-xs text-slate-700 dark:text-slate-200">
                    {paginatedTransactions.map((t) => (
                      <tr
                        key={t.id}
                        className="hover:bg-[#F5F9FF]/70 dark:hover:bg-zinc-800/40 transition-colors"
                      >
                        <td className="py-2.5 px-3 whitespace-nowrap tabular-nums">
                          {format(parseISO(t.date), "dd/MM/yyyy")}
                        </td>
                        <td className="py-2.5 px-3 font-medium whitespace-nowrap">{t.category}</td>
                        <td className="py-2.5 px-3 whitespace-nowrap">{t.payee}</td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                              t.partyType === "VENDOR"
                                ? "bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300"
                                : "bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300"
                            }`}
                          >
                            {t.partyType === "VENDOR" ? "Vendor" : "Direct"}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">{formatModeLabel(t.mode)}</td>
                        <td className="py-2.5 px-3 whitespace-nowrap text-slate-500 dark:text-slate-400">
                          {t.reference}
                        </td>
                        <td className="py-2.5 px-3 max-w-[260px] truncate text-slate-500 dark:text-slate-400">
                          {t.description || "-"}
                        </td>
                        <td className="py-2.5 px-3 text-right font-semibold text-rose-600 dark:text-rose-400 whitespace-nowrap tabular-nums">
                          {formatAmount(t.amount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </CardContent>
          </Card>

          <TablePagination
            page={page}
            totalPages={totalPages}
            total={sortedTransactions.length}
            pageSize={pageSize}
            onPageChange={setPage}
            onPageSizeChange={setPageSize}
            entityName="expenses"
          />
        </TabsContent>

        <TabsContent value="gl" className="mt-0">
          <Card className="rounded-2xl border border-blue-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-xs overflow-hidden min-w-0 w-full">
            <CardContent className="p-0 overflow-x-auto min-w-0">
              {loading ? (
                <div className="text-center py-10 text-sm text-slate-500">Loading...</div>
              ) : activeGlAccounts.length === 0 ? (
                <div className="text-center py-10 text-sm text-slate-400">
                  No GL expense account postings found for this period.
                </div>
              ) : (
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 dark:bg-zinc-950 border-b border-blue-100 dark:border-zinc-800 text-slate-600 dark:text-slate-300">
                    <tr>
                      <th className="py-2.5 px-3 font-bold whitespace-nowrap">Code</th>
                      <th className="py-2.5 px-3 font-bold whitespace-nowrap">Account Name</th>
                      <th className="py-2.5 px-3 font-bold whitespace-nowrap">Type</th>
                      <th className="py-2.5 px-3 text-right font-bold whitespace-nowrap">Entries</th>
                      <th className="py-2.5 px-3 text-right font-bold whitespace-nowrap">Debit</th>
                      <th className="py-2.5 px-3 text-right font-bold whitespace-nowrap">Credit</th>
                      <th className="py-2.5 px-3 text-right font-bold whitespace-nowrap">Net Expense</th>
                      <th className="py-2.5 px-3 text-right font-bold whitespace-nowrap">Share</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-blue-100/70 dark:divide-zinc-800 text-xs text-slate-700 dark:text-slate-200">
                    {activeGlAccounts.map((acc) => (
                      <tr
                        key={acc.id}
                        className="hover:bg-[#F5F9FF]/70 dark:hover:bg-zinc-800/40 transition-colors"
                      >
                        <td className="py-2.5 px-3 font-mono text-slate-500 dark:text-slate-400 whitespace-nowrap">
                          {acc.code}
                        </td>
                        <td className="py-2.5 px-3 font-medium whitespace-nowrap">{acc.name}</td>
                        <td className="py-2.5 px-3 whitespace-nowrap text-slate-500 dark:text-slate-400">
                          {acc.type}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums">{acc.entryCount}</td>
                        <td className="py-2.5 px-3 text-right tabular-nums">{formatAmount(acc.debit)}</td>
                        <td className="py-2.5 px-3 text-right tabular-nums">{formatAmount(acc.credit)}</td>
                        <td className="py-2.5 px-3 text-right font-semibold text-rose-600 dark:text-rose-400 tabular-nums">
                          {formatAmount(acc.net)}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums">{acc.sharePct}%</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="bg-slate-50 dark:bg-zinc-950 border-t border-blue-200/80 dark:border-zinc-800 font-bold text-xs">
                    <tr>
                      <td colSpan={6} className="py-2.5 px-3 text-right text-slate-700 dark:text-slate-300">
                        Total GL Expenses
                      </td>
                      <td className="py-2.5 px-3 text-right text-rose-600 dark:text-rose-400 tabular-nums">
                        {formatAmount(data?.kpis.glTotalExpense || 0)}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums">100%</td>
                    </tr>
                  </tfoot>
                </table>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
