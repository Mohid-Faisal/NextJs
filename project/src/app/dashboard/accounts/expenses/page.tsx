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

  const handleExportPrint = async () => {
    const headers = ["Date", "Category", "Payee / Vendor", "Mode", "Reference", "Description", "Amount"];
    await printReport({
      title: "Expenses Detail Report",
      headers,
      rows: getExportRows(),
      rightAlignColumns: [6],
      summaryItems: [
        { label: "Period", value: PERIOD_LABELS[period] },
        { label: "Transactions", value: data?.kpis.transactionCount || 0 },
        { label: "Total Expenses", value: formatAmount(data?.kpis.totalExpenses || 0) },
      ],
    });
  };

  const handleExportPDF = async () => {
    setIsGeneratingPDF(true);
    try {
      const { Document, Page, Text, View, StyleSheet, pdf } = await import("@react-pdf/renderer");
      const headers = ["Date", "Category", "Payee", "Mode", "Reference", "Amount"];
      const rows = sortedTransactions.map((t) => [
        format(parseISO(t.date), "dd/MM/yyyy"),
        t.category,
        t.payee,
        formatModeLabel(t.mode),
        t.reference,
        formatAmount(t.amount),
      ]);

      const styles = StyleSheet.create({
        page: { flexDirection: "column", backgroundColor: "#ffffff", padding: 28 },
        table: { width: "auto", borderStyle: "solid", borderWidth: 1, borderRightWidth: 0, borderBottomWidth: 0 },
        row: { flexDirection: "row" },
        colHeader: { width: "16.66%", borderStyle: "solid", borderWidth: 1, backgroundColor: "#1e293b", padding: 6 },
        col: { width: "16.66%", borderStyle: "solid", borderWidth: 1, padding: 5 },
        headerText: { fontSize: 8, fontWeight: "bold", color: "#ffffff" },
        cellText: { fontSize: 8, color: "#1e293b" },
      });

      const PdfDoc = () => (
        <Document>
          <Page size="A4" orientation="landscape" style={styles.page}>
            <Text style={{ fontSize: 16, fontWeight: "bold", marginBottom: 4 }}>
              Expenses Detail Report
            </Text>
            <Text style={{ fontSize: 9, color: "#64748b", marginBottom: 14 }}>
              Period: {PERIOD_LABELS[period]} | Transactions: {data?.kpis.transactionCount || 0} | Total:{" "}
              {formatAmount(data?.kpis.totalExpenses || 0)}
            </Text>
            <View style={styles.table}>
              <View style={styles.row}>
                {headers.map((h) => (
                  <View key={h} style={styles.colHeader}>
                    <Text style={styles.headerText}>{h}</Text>
                  </View>
                ))}
              </View>
              {rows.map((row, idx) => (
                <View key={idx} style={styles.row}>
                  {row.map((cell, ci) => (
                    <View key={ci} style={styles.col}>
                      <Text style={styles.cellText}>{String(cell || "-")}</Text>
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
      {/* Header */}
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-3">
        <div>
          <h2 className="text-2xl sm:text-3xl lg:text-4xl font-bold text-gray-800 dark:text-white flex items-center gap-3">
            <Receipt className="w-8 sm:w-10 h-8 sm:h-10 text-rose-600" />
            Expenses Detail Report
          </h2>
          <p className="text-gray-600 dark:text-gray-400 mt-1.5 text-sm">
            Detailed expense breakdown, spending trends, category analytics, and GL account totals
          </p>
          <p className="text-xs sm:text-sm text-blue-600 dark:text-blue-400 mt-1 font-medium">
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

        <div className="flex items-center gap-2 flex-wrap">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={fetchReport}
            disabled={loading}
            className="h-9 gap-1.5 text-xs font-semibold cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </Button>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button className="h-9 w-[110px] justify-between bg-white text-gray-800 hover:bg-gray-100 border border-gray-300 dark:bg-gray-800 dark:text-gray-200 dark:border-gray-600 dark:hover:bg-gray-700 text-xs font-semibold">
                Export
                <Upload className="ml-2 h-4 w-4" />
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
      </div>

      {/* Filters Toolbar */}
      <Card className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50/60 dark:bg-zinc-950/40 shadow-xs">
        <CardContent className="p-3 flex flex-col xl:flex-row items-stretch xl:items-center gap-2.5">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 w-4 h-4" />
            <Input
              placeholder="Search category, vendor, reference, description..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-9 h-9 text-xs sm:text-sm rounded-lg bg-white dark:bg-zinc-900"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Select value={period} onValueChange={(v) => setPeriod(v as PeriodOption)}>
              <SelectTrigger className="w-[155px] h-9 text-xs bg-white dark:bg-zinc-900">
                <Calendar className="w-3.5 h-3.5 mr-1.5 text-slate-400" />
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
                  className="w-[140px] h-9 text-xs bg-white dark:bg-zinc-900"
                />
                <Input
                  type="date"
                  value={customEndDate}
                  onChange={(e) => setCustomEndDate(e.target.value)}
                  className="w-[140px] h-9 text-xs bg-white dark:bg-zinc-900"
                />
              </>
            )}

            <Select value={scope} onValueChange={(v) => setScope(v as ScopeOption)}>
              <SelectTrigger className="w-[165px] h-9 text-xs bg-white dark:bg-zinc-900">
                <SelectValue placeholder="Expense Type" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Expenses</SelectItem>
                <SelectItem value="operating">Operating / Direct</SelectItem>
                <SelectItem value="vendor">Vendor Payments</SelectItem>
              </SelectContent>
            </Select>

            <Select value={categoryFilter} onValueChange={setCategoryFilter}>
              <SelectTrigger className="w-[165px] h-9 text-xs bg-white dark:bg-zinc-900">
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
              <SelectTrigger className="w-[150px] h-9 text-xs bg-white dark:bg-zinc-900">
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
                className="h-9 text-xs gap-1 text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                Reset
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      {error && (
        <Card className="border-red-200 dark:border-red-900 bg-red-50/70 dark:bg-red-950/20">
          <CardContent className="p-4 text-sm text-red-700 dark:text-red-300">{error}</CardContent>
        </Card>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        <Card className="rounded-xl border border-rose-200/70 dark:border-rose-900/40 bg-gradient-to-br from-rose-50/80 to-white dark:from-rose-950/25 dark:to-zinc-900 shadow-xs">
          <CardContent className="p-4">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-rose-700/80 dark:text-rose-300">
                  Total Expenses
                </p>
                <p className="text-2xl font-bold text-slate-900 dark:text-white mt-1.5 tabular-nums">
                  {loading ? "—" : formatAmount(kpis?.totalExpenses || 0)}
                </p>
              </div>
              <div className="w-9 h-9 rounded-lg bg-rose-100 dark:bg-rose-900/40 flex items-center justify-center text-rose-600 dark:text-rose-300">
                <TrendingDown className="w-5 h-5" />
              </div>
            </div>
            <div className="mt-2.5 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>{kpis?.transactionCount || 0} transactions</span>
              {kpis?.changePct !== null && kpis?.changePct !== undefined && (
                <span
                  className={`inline-flex items-center gap-0.5 font-semibold ${
                    kpis.changePct > 0
                      ? "text-rose-600 dark:text-rose-400"
                      : "text-emerald-600 dark:text-emerald-400"
                  }`}
                >
                  {kpis.changePct > 0 ? (
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  ) : (
                    <ArrowDownRight className="w-3.5 h-3.5" />
                  )}
                  {Math.abs(kpis.changePct)}% vs prev
                </span>
              )}
            </div>
          </CardContent>
        </Card>

        <Card className="rounded-xl border border-amber-200/70 dark:border-amber-900/40 bg-gradient-to-br from-amber-50/80 to-white dark:from-amber-950/25 dark:to-zinc-900 shadow-xs">
          <CardContent className="p-4">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-amber-700/80 dark:text-amber-300">
                  Operating / Direct
                </p>
                <p className="text-2xl font-bold text-slate-900 dark:text-white mt-1.5 tabular-nums">
                  {loading ? "—" : formatAmount(kpis?.operatingExpenses || 0)}
                </p>
              </div>
              <div className="w-9 h-9 rounded-lg bg-amber-100 dark:bg-amber-900/40 flex items-center justify-center text-amber-600 dark:text-amber-300">
                <Wallet className="w-5 h-5" />
              </div>
            </div>
            <div className="mt-2.5 text-xs text-slate-500 dark:text-slate-400">
              {operatingShare}% of total expenses
            </div>
          </CardContent>
        </Card>

        <Card className="rounded-xl border border-blue-200/70 dark:border-blue-900/40 bg-gradient-to-br from-blue-50/80 to-white dark:from-blue-950/25 dark:to-zinc-900 shadow-xs">
          <CardContent className="p-4">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-blue-700/80 dark:text-blue-300">
                  Vendor Payments
                </p>
                <p className="text-2xl font-bold text-slate-900 dark:text-white mt-1.5 tabular-nums">
                  {loading ? "—" : formatAmount(kpis?.vendorExpenses || 0)}
                </p>
              </div>
              <div className="w-9 h-9 rounded-lg bg-blue-100 dark:bg-blue-900/40 flex items-center justify-center text-blue-600 dark:text-blue-300">
                <Building2 className="w-5 h-5" />
              </div>
            </div>
            <div className="mt-2.5 text-xs text-slate-500 dark:text-slate-400">
              {vendorShare}% of total expenses
            </div>
          </CardContent>
        </Card>

        <Card className="rounded-xl border border-violet-200/70 dark:border-violet-900/40 bg-gradient-to-br from-violet-50/80 to-white dark:from-violet-950/25 dark:to-zinc-900 shadow-xs">
          <CardContent className="p-4">
            <div className="flex items-start justify-between">
              <div className="min-w-0 pr-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-violet-700/80 dark:text-violet-300">
                  Avg Expense / GL Total
                </p>
                <p className="text-2xl font-bold text-slate-900 dark:text-white mt-1.5 tabular-nums">
                  {loading ? "—" : formatAmount(kpis?.averageExpense || 0)}
                </p>
              </div>
              <div className="w-9 h-9 rounded-lg bg-violet-100 dark:bg-violet-900/40 flex items-center justify-center text-violet-600 dark:text-violet-300 shrink-0">
                <Layers className="w-5 h-5" />
              </div>
            </div>
            <div className="mt-2.5 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 gap-2">
              <span className="truncate">
                Top: {kpis?.topCategory?.name || "—"}
              </span>
              <span className="shrink-0 tabular-nums font-medium">
                GL: {formatCompact(kpis?.glTotalExpense || 0)}
              </span>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Charts Row 1: Monthly Trend + Category Donut */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <Card className="xl:col-span-2 rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-xs">
          <CardHeader className="pb-2">
            <CardTitle className="text-base font-bold flex items-center gap-2 text-slate-800 dark:text-white">
              <BarChart3 className="w-4.5 h-4.5 text-blue-600" />
              Monthly Expense Trend
            </CardTitle>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Operating / direct expenses vs. vendor payments with total spend line
            </p>
          </CardHeader>
          <CardContent className="pt-2">
            {loading ? (
              <div className="h-[290px] flex items-center justify-center text-sm text-slate-400">
                Loading chart...
              </div>
            ) : (data?.monthlyTrend || []).length === 0 ? (
              <div className="h-[290px] flex items-center justify-center text-sm text-slate-400">
                No trend data for the selected filters.
              </div>
            ) : (
              <div className="h-[290px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={data?.monthlyTrend || []} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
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
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-xs">
          <CardHeader className="pb-2">
            <CardTitle className="text-base font-bold flex items-center gap-2 text-slate-800 dark:text-white">
              <PieChartIcon className="w-4.5 h-4.5 text-rose-600" />
              Expense Share by Category
            </CardTitle>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Percentage distribution across categories
            </p>
          </CardHeader>
          <CardContent className="pt-2">
            {loading ? (
              <div className="h-[290px] flex items-center justify-center text-sm text-slate-400">
                Loading chart...
              </div>
            ) : pieData.length === 0 ? (
              <div className="h-[290px] flex items-center justify-center text-sm text-slate-400">
                No category data available.
              </div>
            ) : (
              <div className="flex flex-col h-[290px]">
                <div className="h-[185px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={pieData}
                        dataKey="amount"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius={48}
                        outerRadius={78}
                        paddingAngle={2}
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
                </div>
                <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 overflow-y-auto pt-1 text-[11px]">
                  {pieData.map((item, idx) => (
                    <div key={item.name} className="flex items-center justify-between gap-1.5 min-w-0">
                      <span className="flex items-center gap-1.5 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: CHART_COLORS[idx % CHART_COLORS.length] }}
                        />
                        <span className="truncate text-slate-700 dark:text-slate-300">{item.name}</span>
                      </span>
                      <span className="font-semibold text-slate-900 dark:text-white shrink-0 tabular-nums">
                        {item.sharePct}%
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
                    margin={{ top: 4, right: 16, left: 4, bottom: 4 }}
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
                    <Bar dataKey="amount" fill="#10b981" radius={[0, 4, 4, 0]} />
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
                    margin={{ top: 8, right: 12, left: 0, bottom: 8 }}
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
                    <Bar dataKey="amount" fill="#8b5cf6" radius={[4, 4, 0, 0]} />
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
