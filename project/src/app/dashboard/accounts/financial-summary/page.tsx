"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { format, parseISO } from "date-fns";
import {
  Activity,
  ArrowDownLeft,
  ArrowDownRight,
  ArrowUpRight,
  Banknote,
  BarChart3,
  Briefcase,
  Building2,
  Calendar,
  CreditCard,
  DollarSign,
  FileText,
  Landmark,
  Layers,
  PieChart as PieChartIcon,
  Printer,
  RefreshCw,
  Scale,
  TrendingDown,
  TrendingUp,
  Users,
  Wallet,
} from "lucide-react";
import {
  Area,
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
import { printReport } from "@/lib/reportPrint";

type PeriodOption =
  | "month"
  | "last3month"
  | "last6month"
  | "last12month"
  | "financialyear"
  | "custom"
  | "all";

type FinancialSummaryData = {
  period: PeriodOption;
  range: { from: string | null; to: string };
  kpis: {
    totalRevenue: number;
    totalExpense: number;
    netProfit: number;
    profitMargin: number;
    cashInflow: number;
    cashOutflow: number;
    netCashFlow: number;
    vendorPaymentsTotal: number;
    totalReceivables: number;
    activeDebtorsCount: number;
    totalPayables: number;
    activeCreditorsCount: number;
    changes: {
      revenuePct: number | null;
      expensePct: number | null;
      netProfitPct: number | null;
      netCashFlowPct: number | null;
    };
  };
  balanceSheet: {
    totalAssets: number;
    totalLiabilities: number;
    totalEquity: number;
    cashAndBankBalance: number;
    netWorkingPosition: number;
  };
  monthlyTrend: Array<{
    monthKey: string;
    month: string;
    revenue: number;
    expenses: number;
    netProfit: number;
    cashInflow: number;
    cashOutflow: number;
  }>;
  expenseBreakdown: Array<{ name: string; amount: number }>;
  revenueBreakdown: Array<{ name: string; amount: number }>;
  paymentModes: Array<{
    mode: string;
    inflow: number;
    outflow: number;
    count: number;
  }>;
  invoiceBreakdown: Array<{
    status: string;
    count: number;
    amount: number;
  }>;
  topReceivables: Array<{
    id: number;
    companyName: string;
    contactPerson: string;
    balance: number;
    creditLimit: number;
  }>;
  topPayables: Array<{
    id: number;
    companyName: string;
    contactPerson: string;
    balance: number;
    creditLimit: number;
  }>;
  recentActivity: Array<{
    id: number;
    transactionType: string;
    category: string;
    date: string;
    amount: number;
    fromAccount: string;
    toAccount: string;
    mode: string;
    reference: string;
    invoice: string;
    description: string;
  }>;
};

const CHART_COLORS = [
  "#0057FF",
  "#0EA5E9",
  "#10B981",
  "#F59E0B",
  "#8B5CF6",
  "#F43F5E",
  "#64748B",
];

function formatMoney(value: number): string {
  return value.toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function formatCompact(value: number): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? "-" : "";
  if (abs >= 1_000_000_000) return `${sign}${(abs / 1_000_000_000).toFixed(2)}B`;
  if (abs >= 1_000_000) return `${sign}${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `${sign}${(abs / 1_000).toFixed(1)}K`;
  return `${sign}${abs.toFixed(0)}`;
}

function DeltaBadge({
  pct,
  invertGood = false,
}: {
  pct: number | null;
  invertGood?: boolean;
}) {
  if (pct === null) {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-slate-100 text-slate-600 dark:bg-zinc-800 dark:text-zinc-400">
        No prior data
      </span>
    );
  }
  const isPositive = pct >= 0;
  const isGood = invertGood ? !isPositive : isPositive;
  return (
    <span
      className={`inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[11px] font-semibold ${
        isGood
          ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300"
          : "bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300"
      }`}
    >
      {isPositive ? (
        <ArrowUpRight className="w-3 h-3" />
      ) : (
        <ArrowDownRight className="w-3 h-3" />
      )}
      {Math.abs(pct).toFixed(1)}% vs prior
    </span>
  );
}

export default function FinancialSummaryPage() {
  const router = useRouter();
  const [period, setPeriod] = useState<PeriodOption>("last6month");
  const [customStartDate, setCustomStartDate] = useState("");
  const [customEndDate, setCustomEndDate] = useState("");
  const [chartTab, setChartTab] = useState<"pnl" | "cashflow">("pnl");
  const [data, setData] = useState<FinancialSummaryData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchSummary = useCallback(async () => {
    if (period === "custom" && (!customStartDate || !customEndDate)) {
      return;
    }

    try {
      setLoading(true);
      setError(null);
      const params = new URLSearchParams({ period });
      if (period === "custom" && customStartDate && customEndDate) {
        const [sy, sm, sd] = customStartDate.split("-").map(Number);
        const [ey, em, ed] = customEndDate.split("-").map(Number);
        params.set(
          "fromDate",
          new Date(sy, sm - 1, sd, 0, 0, 0, 0).toISOString()
        );
        params.set(
          "toDate",
          new Date(ey, em - 1, ed, 23, 59, 59, 999).toISOString()
        );
      }

      const res = await fetch(`/api/accounts/financial-summary?${params}`);
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json?.error || "Failed to load financial summary");
      }
      setData(json);
    } catch (err: any) {
      setError(err?.message || "Failed to load financial summary");
    } finally {
      setLoading(false);
    }
  }, [period, customStartDate, customEndDate]);

  useEffect(() => {
    fetchSummary();
  }, [fetchSummary]);

  const totalExpenseBreakdown = useMemo(
    () =>
      (data?.expenseBreakdown || []).reduce((sum, item) => sum + item.amount, 0),
    [data]
  );

  const handlePrintSummary = async () => {
    if (!data) return;
    const headers = [
      "Month",
      "Revenue",
      "Expenses",
      "Net Profit",
      "Cash Inflow",
      "Cash Outflow",
    ];
    const rows = data.monthlyTrend.map((m) => [
      m.month,
      formatMoney(m.revenue),
      formatMoney(m.expenses),
      formatMoney(m.netProfit),
      formatMoney(m.cashInflow),
      formatMoney(m.cashOutflow),
    ]);
    await printReport({
      title: "Financial Summary & Analytics Report",
      headers,
      rows,
      rightAlignColumns: [1, 2, 3, 4, 5],
      summaryItems: [
        { label: "Total Revenue", value: formatMoney(data.kpis.totalRevenue) },
        { label: "Total Expenses", value: formatMoney(data.kpis.totalExpense) },
        {
          label: "Net Profit",
          value: `${formatMoney(data.kpis.netProfit)} (${data.kpis.profitMargin.toFixed(1)}%)`,
        },
        { label: "Net Cash Flow", value: formatMoney(data.kpis.netCashFlow) },
        {
          label: "Receivables (AR)",
          value: formatMoney(data.kpis.totalReceivables),
        },
        {
          label: "Payables (AP)",
          value: formatMoney(data.kpis.totalPayables),
        },
      ],
      footerRow: [
        "Period Total",
        formatMoney(data.kpis.totalRevenue),
        formatMoney(data.kpis.totalExpense),
        formatMoney(data.kpis.netProfit),
        formatMoney(data.kpis.cashInflow),
        formatMoney(data.kpis.cashOutflow),
      ],
    });
  };

  return (
    <div className="w-full min-h-full p-3 sm:p-4 lg:p-5 bg-slate-50/50 dark:bg-zinc-950 space-y-4">
      {/* Executive Header */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 bg-white dark:bg-zinc-900 border border-blue-200/80 dark:border-zinc-800 rounded-2xl p-5 shadow-xs">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-[#0057FF]/10 text-[#0057FF] flex items-center justify-center border border-[#0057FF]/20">
              <BarChart3 className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
                Financial Summary &amp; Analytics
              </h1>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-zinc-400">
                Centralized logistics finance overview — revenue, profitability, cash flow, receivables &amp; payables
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Select
            value={period}
            onValueChange={(v) => setPeriod(v as PeriodOption)}
          >
            <SelectTrigger className="w-[165px] h-9 text-xs bg-white dark:bg-zinc-900">
              <SelectValue placeholder="Select period" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="month">Current Month</SelectItem>
              <SelectItem value="last3month">Last 3 Months</SelectItem>
              <SelectItem value="last6month">Last 6 Months</SelectItem>
              <SelectItem value="last12month">Last 12 Months</SelectItem>
              <SelectItem value="financialyear">Financial Year</SelectItem>
              <SelectItem value="all">All Time</SelectItem>
              <SelectItem value="custom">Custom Period</SelectItem>
            </SelectContent>
          </Select>

          {period === "custom" && (
            <div className="flex flex-wrap items-center gap-2">
              <Calendar className="w-4 h-4 text-slate-400" />
              <Input
                type="date"
                value={customStartDate}
                onChange={(e) => setCustomStartDate(e.target.value)}
                className="w-36 h-9 text-xs"
              />
              <span className="text-xs text-slate-400">to</span>
              <Input
                type="date"
                value={customEndDate}
                onChange={(e) => setCustomEndDate(e.target.value)}
                className="w-36 h-9 text-xs"
              />
            </div>
          )}

          <Button
            variant="outline"
            size="sm"
            onClick={fetchSummary}
            disabled={loading}
            className="h-9 text-xs gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={handlePrintSummary}
            disabled={!data || loading}
            className="h-9 text-xs gap-1.5"
          >
            <Printer className="w-3.5 h-3.5" />
            Print
          </Button>

          <Button
            size="sm"
            onClick={() => router.push("/dashboard/accounts/income-statement")}
            className="h-9 text-xs bg-[#0057FF] hover:bg-[#0046CC] text-white gap-1.5"
          >
            <FileText className="w-3.5 h-3.5" />
            Income Statement
          </Button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 dark:bg-rose-950/30 dark:border-rose-900 px-4 py-3 text-sm text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {loading && !data ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="h-32 rounded-2xl border border-blue-100 dark:border-zinc-800 bg-white dark:bg-zinc-900 animate-pulse"
            />
          ))}
        </div>
      ) : data ? (
        <>
          {/* Primary Executive KPIs */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
            {/* Revenue */}
            <Card
              onClick={() => router.push("/dashboard/accounts/income-statement")}
              className="rounded-2xl border border-blue-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-xs hover:border-[#0057FF]/50 transition-colors cursor-pointer"
            >
              <CardContent className="p-5">
                <div className="flex items-start justify-between">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                      Total Revenue
                    </p>
                    <p className="text-2xl font-bold text-slate-900 dark:text-white mt-1.5">
                      {formatMoney(data.kpis.totalRevenue)}
                    </p>
                  </div>
                  <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                    <TrendingUp className="w-5 h-5" />
                  </div>
                </div>
                <div className="mt-3 flex items-center justify-between">
                  <DeltaBadge pct={data.kpis.changes.revenuePct} />
                  <span className="text-[11px] text-slate-400">GL Revenue</span>
                </div>
              </CardContent>
            </Card>

            {/* Expenses */}
            <Card
              onClick={() => router.push("/dashboard/accounts/income-statement")}
              className="rounded-2xl border border-blue-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-xs hover:border-[#0057FF]/50 transition-colors cursor-pointer"
            >
              <CardContent className="p-5">
                <div className="flex items-start justify-between">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                      Total Expenses
                    </p>
                    <p className="text-2xl font-bold text-slate-900 dark:text-white mt-1.5">
                      {formatMoney(data.kpis.totalExpense)}
                    </p>
                  </div>
                  <div className="w-10 h-10 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 flex items-center justify-center">
                    <TrendingDown className="w-5 h-5" />
                  </div>
                </div>
                <div className="mt-3 flex items-center justify-between">
                  <DeltaBadge pct={data.kpis.changes.expensePct} invertGood />
                  <span className="text-[11px] text-slate-400">GL Operating Cost</span>
                </div>
              </CardContent>
            </Card>

            {/* Net Profit */}
            <Card
              onClick={() => router.push("/dashboard/accounts/income-statement")}
              className="rounded-2xl border border-blue-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-xs hover:border-[#0057FF]/50 transition-colors cursor-pointer"
            >
              <CardContent className="p-5">
                <div className="flex items-start justify-between">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                      Net Profit
                    </p>
                    <p
                      className={`text-2xl font-bold mt-1.5 ${
                        data.kpis.netProfit >= 0
                          ? "text-emerald-600 dark:text-emerald-400"
                          : "text-rose-600 dark:text-rose-400"
                      }`}
                    >
                      {formatMoney(data.kpis.netProfit)}
                    </p>
                  </div>
                  <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/40 text-[#0057FF] flex items-center justify-center">
                    <DollarSign className="w-5 h-5" />
                  </div>
                </div>
                <div className="mt-3 flex items-center justify-between">
                  <DeltaBadge pct={data.kpis.changes.netProfitPct} />
                  <span className="text-[11px] font-semibold text-slate-600 dark:text-zinc-300">
                    Margin: {data.kpis.profitMargin.toFixed(1)}%
                  </span>
                </div>
              </CardContent>
            </Card>

            {/* Net Cash Flow */}
            <Card
              onClick={() => router.push("/dashboard/accounts/payments")}
              className="rounded-2xl border border-blue-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-xs hover:border-[#0057FF]/50 transition-colors cursor-pointer"
            >
              <CardContent className="p-5">
                <div className="flex items-start justify-between">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                      Net Cash Flow
                    </p>
                    <p
                      className={`text-2xl font-bold mt-1.5 ${
                        data.kpis.netCashFlow >= 0
                          ? "text-slate-900 dark:text-white"
                          : "text-rose-600 dark:text-rose-400"
                      }`}
                    >
                      {formatMoney(data.kpis.netCashFlow)}
                    </p>
                  </div>
                  <div className="w-10 h-10 rounded-xl bg-sky-50 dark:bg-sky-950/40 text-sky-600 dark:text-sky-400 flex items-center justify-center">
                    <Activity className="w-5 h-5" />
                  </div>
                </div>
                <div className="mt-3 flex items-center justify-between text-[11px]">
                  <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                    In: {formatCompact(data.kpis.cashInflow)}
                  </span>
                  <span className="text-rose-600 dark:text-rose-400 font-medium">
                    Out: {formatCompact(data.kpis.cashOutflow)}
                  </span>
                  <DeltaBadge pct={data.kpis.changes.netCashFlowPct} />
                </div>
              </CardContent>
            </Card>

            {/* Accounts Receivable */}
            <Card
              onClick={() => router.push("/dashboard/accounts/customer-balances")}
              className="rounded-2xl border border-blue-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-xs hover:border-[#0057FF]/50 transition-colors cursor-pointer"
            >
              <CardContent className="p-5">
                <div className="flex items-start justify-between">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                      Accounts Receivable (AR)
                    </p>
                    <p className="text-2xl font-bold text-slate-900 dark:text-white mt-1.5">
                      {formatMoney(data.kpis.totalReceivables)}
                    </p>
                  </div>
                  <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400 flex items-center justify-center">
                    <Users className="w-5 h-5" />
                  </div>
                </div>
                <div className="mt-3 flex items-center justify-between text-[11px] text-slate-500 dark:text-zinc-400">
                  <span>{data.kpis.activeDebtorsCount} customers with open balance</span>
                  <span className="text-[#0057FF] font-semibold">View AR →</span>
                </div>
              </CardContent>
            </Card>

            {/* Accounts Payable */}
            <Card
              onClick={() => router.push("/dashboard/accounts/vendor-balances")}
              className="rounded-2xl border border-blue-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-xs hover:border-[#0057FF]/50 transition-colors cursor-pointer"
            >
              <CardContent className="p-5">
                <div className="flex items-start justify-between">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                      Accounts Payable (AP)
                    </p>
                    <p className="text-2xl font-bold text-slate-900 dark:text-white mt-1.5">
                      {formatMoney(data.kpis.totalPayables)}
                    </p>
                  </div>
                  <div className="w-10 h-10 rounded-xl bg-violet-50 dark:bg-violet-950/40 text-violet-600 dark:text-violet-400 flex items-center justify-center">
                    <Briefcase className="w-5 h-5" />
                  </div>
                </div>
                <div className="mt-3 flex items-center justify-between text-[11px] text-slate-500 dark:text-zinc-400">
                  <span>{data.kpis.activeCreditorsCount} vendors with open balance</span>
                  <span className="text-[#0057FF] font-semibold">View AP →</span>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Balance Sheet & Liquidity Snapshot Strip */}
          <Card className="rounded-2xl border border-blue-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-xs">
            <CardContent className="p-4 sm:p-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
                <div className="flex items-center gap-2">
                  <Scale className="w-4 h-4 text-[#0057FF]" />
                  <h2 className="text-sm font-bold text-slate-800 dark:text-white">
                    Balance Sheet &amp; Liquidity Position
                  </h2>
                </div>
                <div className="flex items-center gap-3 text-xs">
                  <button
                    onClick={() => router.push("/dashboard/accounts/balance-sheet")}
                    className="text-[#0057FF] hover:underline font-semibold cursor-pointer"
                  >
                    Open Balance Sheet →
                  </button>
                  <button
                    onClick={() => router.push("/dashboard/chart-of-accounts")}
                    className="text-slate-500 hover:text-slate-800 dark:hover:text-white font-medium cursor-pointer"
                  >
                    Chart of Accounts
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                <div className="rounded-xl bg-slate-50 dark:bg-zinc-800/50 border border-slate-200/60 dark:border-zinc-800 p-3">
                  <span className="text-[11px] text-slate-500 dark:text-zinc-400 font-medium flex items-center gap-1">
                    <Landmark className="w-3.5 h-3.5 text-[#0057FF]" />
                    Total Assets
                  </span>
                  <p className="text-base font-bold text-slate-900 dark:text-white mt-1">
                    {formatCompact(data.balanceSheet.totalAssets)}
                  </p>
                </div>
                <div className="rounded-xl bg-slate-50 dark:bg-zinc-800/50 border border-slate-200/60 dark:border-zinc-800 p-3">
                  <span className="text-[11px] text-slate-500 dark:text-zinc-400 font-medium flex items-center gap-1">
                    <Layers className="w-3.5 h-3.5 text-rose-500" />
                    Total Liabilities
                  </span>
                  <p className="text-base font-bold text-slate-900 dark:text-white mt-1">
                    {formatCompact(data.balanceSheet.totalLiabilities)}
                  </p>
                </div>
                <div className="rounded-xl bg-slate-50 dark:bg-zinc-800/50 border border-slate-200/60 dark:border-zinc-800 p-3">
                  <span className="text-[11px] text-slate-500 dark:text-zinc-400 font-medium flex items-center gap-1">
                    <Building2 className="w-3.5 h-3.5 text-emerald-500" />
                    Total Equity
                  </span>
                  <p className="text-base font-bold text-slate-900 dark:text-white mt-1">
                    {formatCompact(data.balanceSheet.totalEquity)}
                  </p>
                </div>
                <div className="rounded-xl bg-slate-50 dark:bg-zinc-800/50 border border-slate-200/60 dark:border-zinc-800 p-3">
                  <span className="text-[11px] text-slate-500 dark:text-zinc-400 font-medium flex items-center gap-1">
                    <Wallet className="w-3.5 h-3.5 text-sky-500" />
                    Cash &amp; Bank
                  </span>
                  <p className="text-base font-bold text-slate-900 dark:text-white mt-1">
                    {formatCompact(data.balanceSheet.cashAndBankBalance)}
                  </p>
                </div>
                <div className="rounded-xl bg-slate-50 dark:bg-zinc-800/50 border border-slate-200/60 dark:border-zinc-800 p-3 col-span-2 sm:col-span-1">
                  <span className="text-[11px] text-slate-500 dark:text-zinc-400 font-medium flex items-center gap-1">
                    <ArrowDownLeft className="w-3.5 h-3.5 text-amber-500" />
                    Net AR − AP
                  </span>
                  <p
                    className={`text-base font-bold mt-1 ${
                      data.balanceSheet.netWorkingPosition >= 0
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-rose-600 dark:text-rose-400"
                    }`}
                  >
                    {formatCompact(data.balanceSheet.netWorkingPosition)}
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Main Charts Row */}
          <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
            {/* Revenue / Expenses / Cash Flow Trend */}
            <Card className="xl:col-span-2 rounded-2xl border border-blue-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-xs">
              <CardHeader className="pb-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-base font-bold text-slate-900 dark:text-white">
                    {chartTab === "pnl"
                      ? "Revenue, Expenses & Net Profit Trend"
                      : "Monthly Cash Inflow vs Cash Outflow"}
                  </CardTitle>
                  <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                    {chartTab === "pnl"
                      ? "General ledger performance by month"
                      : "Actual payment receipts vs disbursements by month"}
                  </p>
                </div>
                <div className="inline-flex rounded-lg bg-slate-100 dark:bg-zinc-800 p-1">
                  <button
                    onClick={() => setChartTab("pnl")}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                      chartTab === "pnl"
                        ? "bg-white dark:bg-zinc-900 text-[#0057FF] shadow-xs"
                        : "text-slate-600 dark:text-zinc-400 hover:text-slate-900"
                    }`}
                  >
                    P&amp;L Trend
                  </button>
                  <button
                    onClick={() => setChartTab("cashflow")}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                      chartTab === "cashflow"
                        ? "bg-white dark:bg-zinc-900 text-[#0057FF] shadow-xs"
                        : "text-slate-600 dark:text-zinc-400 hover:text-slate-900"
                    }`}
                  >
                    Cash Flow
                  </button>
                </div>
              </CardHeader>
              <CardContent className="pt-2">
                <div className="h-[320px] w-full">
                  {data.monthlyTrend.length === 0 ? (
                    <div className="h-full flex items-center justify-center text-sm text-slate-400">
                      No trend data available for this period.
                    </div>
                  ) : chartTab === "pnl" ? (
                    <ResponsiveContainer width="100%" height="100%">
                      <ComposedChart data={data.monthlyTrend}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                        <YAxis
                          tick={{ fontSize: 11 }}
                          tickFormatter={(v) => formatCompact(Number(v))}
                        />
                        <Tooltip
                          formatter={(value: any) => formatMoney(Number(value))}
                        />
                        <Legend wrapperStyle={{ fontSize: 12 }} />
                        <Bar
                          dataKey="revenue"
                          name="Revenue"
                          fill="#0057FF"
                          radius={[4, 4, 0, 0]}
                        />
                        <Bar
                          dataKey="expenses"
                          name="Expenses"
                          fill="#F43F5E"
                          radius={[4, 4, 0, 0]}
                        />
                        <Line
                          type="monotone"
                          dataKey="netProfit"
                          name="Net Profit"
                          stroke="#10B981"
                          strokeWidth={2.5}
                          dot={{ r: 3 }}
                        />
                      </ComposedChart>
                    </ResponsiveContainer>
                  ) : (
                    <ResponsiveContainer width="100%" height="100%">
                      <ComposedChart data={data.monthlyTrend}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                        <YAxis
                          tick={{ fontSize: 11 }}
                          tickFormatter={(v) => formatCompact(Number(v))}
                        />
                        <Tooltip
                          formatter={(value: any) => formatMoney(Number(value))}
                        />
                        <Legend wrapperStyle={{ fontSize: 12 }} />
                        <Area
                          type="monotone"
                          dataKey="cashInflow"
                          name="Cash Inflow"
                          fill="#10B981"
                          fillOpacity={0.2}
                          stroke="#10B981"
                          strokeWidth={2}
                        />
                        <Area
                          type="monotone"
                          dataKey="cashOutflow"
                          name="Cash Outflow"
                          fill="#F59E0B"
                          fillOpacity={0.2}
                          stroke="#F59E0B"
                          strokeWidth={2}
                        />
                      </ComposedChart>
                    </ResponsiveContainer>
                  )}
                </div>
              </CardContent>
            </Card>

            {/* Expense Breakdown */}
            <Card className="rounded-2xl border border-blue-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-xs">
              <CardHeader className="pb-2">
                <CardTitle className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <PieChartIcon className="w-4 h-4 text-[#0057FF]" />
                  Expense Breakdown
                </CardTitle>
                <p className="text-xs text-slate-500 dark:text-zinc-400">
                  Top operating expense accounts
                </p>
              </CardHeader>
              <CardContent>
                {data.expenseBreakdown.length === 0 ? (
                  <div className="h-[300px] flex items-center justify-center text-sm text-slate-400">
                    No expense entries in this period.
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="h-[180px] w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={data.expenseBreakdown}
                            dataKey="amount"
                            nameKey="name"
                            innerRadius={48}
                            outerRadius={76}
                            paddingAngle={2}
                          >
                            {data.expenseBreakdown.map((_, idx) => (
                              <Cell
                                key={idx}
                                fill={CHART_COLORS[idx % CHART_COLORS.length]}
                              />
                            ))}
                          </Pie>
                          <Tooltip
                            formatter={(value: any) => formatMoney(Number(value))}
                          />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>
                    <div className="space-y-2">
                      {data.expenseBreakdown.slice(0, 5).map((item, idx) => {
                        const pct =
                          totalExpenseBreakdown > 0
                            ? (item.amount / totalExpenseBreakdown) * 100
                            : 0;
                        return (
                          <div key={item.name} className="space-y-1 text-xs">
                            <div className="flex items-center justify-between gap-2">
                              <span className="flex items-center gap-2 truncate text-slate-700 dark:text-zinc-200 font-medium">
                                <span
                                  className="w-2.5 h-2.5 rounded-full shrink-0"
                                  style={{
                                    backgroundColor:
                                      CHART_COLORS[idx % CHART_COLORS.length],
                                  }}
                                />
                                <span className="truncate">{item.name}</span>
                              </span>
                              <span className="font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                                {formatCompact(item.amount)} ({pct.toFixed(0)}%)
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Payment Modes & Invoice Collection Health */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Payment Mode Mix */}
            <Card className="rounded-2xl border border-blue-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-xs">
              <CardHeader className="pb-2">
                <CardTitle className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <CreditCard className="w-4 h-4 text-[#0057FF]" />
                  Cash Flow by Payment Mode
                </CardTitle>
              </CardHeader>
              <CardContent>
                {data.paymentModes.length === 0 ? (
                  <div className="py-10 text-center text-sm text-slate-400">
                    No payments recorded in this period.
                  </div>
                ) : (
                  <div className="h-[230px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={data.paymentModes}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis dataKey="mode" tick={{ fontSize: 11 }} />
                        <YAxis
                          tick={{ fontSize: 11 }}
                          tickFormatter={(v) => formatCompact(Number(v))}
                        />
                        <Tooltip
                          formatter={(value: any) => formatMoney(Number(value))}
                        />
                        <Legend wrapperStyle={{ fontSize: 12 }} />
                        <Bar
                          dataKey="inflow"
                          name="Inflow"
                          fill="#10B981"
                          radius={[4, 4, 0, 0]}
                        />
                        <Bar
                          dataKey="outflow"
                          name="Outflow"
                          fill="#F59E0B"
                          radius={[4, 4, 0, 0]}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Invoice Collection Health */}
            <Card className="rounded-2xl border border-blue-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-xs">
              <CardHeader className="pb-2 flex flex-row items-center justify-between">
                <CardTitle className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Banknote className="w-4 h-4 text-[#0057FF]" />
                  Customer Invoice Status Breakdown
                </CardTitle>
                <button
                  onClick={() => router.push("/dashboard/income/invoices")}
                  className="text-xs text-[#0057FF] hover:underline font-semibold cursor-pointer"
                >
                  View Invoices →
                </button>
              </CardHeader>
              <CardContent>
                {data.invoiceBreakdown.length === 0 ? (
                  <div className="py-10 text-center text-sm text-slate-400">
                    No customer invoices found in this period.
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-3 pt-2">
                    {data.invoiceBreakdown.map((inv) => {
                      const badgeColor =
                        inv.status === "Paid"
                          ? "bg-emerald-50 border-emerald-200 text-emerald-700 dark:bg-emerald-950/30 dark:border-emerald-900 dark:text-emerald-300"
                          : inv.status === "Partial"
                          ? "bg-amber-50 border-amber-200 text-amber-700 dark:bg-amber-950/30 dark:border-amber-900 dark:text-amber-300"
                          : inv.status === "Overdue"
                          ? "bg-rose-50 border-rose-200 text-rose-700 dark:bg-rose-950/30 dark:border-rose-900 dark:text-rose-300"
                          : "bg-slate-50 border-slate-200 text-slate-700 dark:bg-zinc-800/50 dark:border-zinc-700 dark:text-zinc-200";
                      return (
                        <div
                          key={inv.status}
                          className={`rounded-xl border p-3.5 ${badgeColor}`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-bold uppercase tracking-wider">
                              {inv.status}
                            </span>
                            <span className="text-xs font-semibold">
                              {inv.count} invoices
                            </span>
                          </div>
                          <p className="text-lg font-bold mt-1.5">
                            {formatMoney(inv.amount)}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Top Receivables & Top Payables Tables */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Top Receivables */}
            <Card className="rounded-2xl border border-blue-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-xs overflow-hidden min-w-0">
              <div className="px-4 py-3 border-b border-blue-100 dark:border-zinc-800 flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Top Customer Receivables
                </h3>
                <button
                  onClick={() =>
                    router.push("/dashboard/accounts/customer-balances")
                  }
                  className="text-xs text-[#0057FF] hover:underline font-semibold cursor-pointer"
                >
                  All Customers →
                </button>
              </div>
              <CardContent className="p-0 overflow-x-auto min-w-0">
                {data.topReceivables.length === 0 ? (
                  <div className="text-center py-8 text-xs text-slate-400">
                    No outstanding customer receivables.
                  </div>
                ) : (
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 dark:bg-zinc-950 border-b border-blue-100 dark:border-zinc-800 text-slate-600 dark:text-slate-300">
                      <tr>
                        <th className="py-2.5 px-3 font-bold">Customer</th>
                        <th className="py-2.5 px-3 font-bold">Contact</th>
                        <th className="py-2.5 px-3 text-right font-bold">
                          Balance
                        </th>
                        <th className="py-2.5 px-3 text-center font-bold">
                          Ledger
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-blue-100/70 dark:divide-zinc-800 text-xs text-slate-700 dark:text-slate-200">
                      {data.topReceivables.map((c) => (
                        <tr
                          key={c.id}
                          className="hover:bg-[#F5F9FF]/70 dark:hover:bg-zinc-800/40 transition-colors"
                        >
                          <td className="py-2.5 px-3 font-medium">
                            {c.companyName}
                          </td>
                          <td className="py-2.5 px-3 text-slate-500">
                            {c.contactPerson}
                          </td>
                          <td className="py-2.5 px-3 text-right font-semibold text-rose-600 dark:text-rose-400 whitespace-nowrap">
                            {formatMoney(c.balance)}
                          </td>
                          <td className="py-2.5 px-3 text-center">
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-7 text-xs"
                              onClick={() =>
                                router.push(
                                  `/dashboard/accounts/transactions/customer/${c.id}`
                                )
                              }
                            >
                              View
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </CardContent>
            </Card>

            {/* Top Payables */}
            <Card className="rounded-2xl border border-blue-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-xs overflow-hidden min-w-0">
              <div className="px-4 py-3 border-b border-blue-100 dark:border-zinc-800 flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Top Vendor Payables
                </h3>
                <button
                  onClick={() =>
                    router.push("/dashboard/accounts/vendor-balances")
                  }
                  className="text-xs text-[#0057FF] hover:underline font-semibold cursor-pointer"
                >
                  All Vendors →
                </button>
              </div>
              <CardContent className="p-0 overflow-x-auto min-w-0">
                {data.topPayables.length === 0 ? (
                  <div className="text-center py-8 text-xs text-slate-400">
                    No outstanding vendor payables.
                  </div>
                ) : (
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 dark:bg-zinc-950 border-b border-blue-100 dark:border-zinc-800 text-slate-600 dark:text-slate-300">
                      <tr>
                        <th className="py-2.5 px-3 font-bold">Vendor</th>
                        <th className="py-2.5 px-3 font-bold">Contact</th>
                        <th className="py-2.5 px-3 text-right font-bold">
                          Balance
                        </th>
                        <th className="py-2.5 px-3 text-center font-bold">
                          Ledger
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-blue-100/70 dark:divide-zinc-800 text-xs text-slate-700 dark:text-slate-200">
                      {data.topPayables.map((v) => (
                        <tr
                          key={v.id}
                          className="hover:bg-[#F5F9FF]/70 dark:hover:bg-zinc-800/40 transition-colors"
                        >
                          <td className="py-2.5 px-3 font-medium">
                            {v.companyName}
                          </td>
                          <td className="py-2.5 px-3 text-slate-500">
                            {v.contactPerson}
                          </td>
                          <td className="py-2.5 px-3 text-right font-semibold text-amber-600 dark:text-amber-400 whitespace-nowrap">
                            {formatMoney(v.balance)}
                          </td>
                          <td className="py-2.5 px-3 text-center">
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-7 text-xs"
                              onClick={() =>
                                router.push(
                                  `/dashboard/accounts/transactions/vendor/${v.id}`
                                )
                              }
                            >
                              View
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Recent Financial Activity */}
          <Card className="rounded-2xl border border-blue-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-xs overflow-hidden min-w-0">
            <div className="px-4 py-3 border-b border-blue-100 dark:border-zinc-800 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Recent Financial Transactions
              </h3>
              <button
                onClick={() => router.push("/dashboard/accounts/payments")}
                className="text-xs text-[#0057FF] hover:underline font-semibold cursor-pointer"
              >
                View All Transactions →
              </button>
            </div>
            <CardContent className="p-0 overflow-x-auto min-w-0">
              {data.recentActivity.length === 0 ? (
                <div className="text-center py-8 text-xs text-slate-400">
                  No recent transactions in this period.
                </div>
              ) : (
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 dark:bg-zinc-950 border-b border-blue-100 dark:border-zinc-800 text-slate-600 dark:text-slate-300">
                    <tr>
                      <th className="py-2.5 px-3 font-bold whitespace-nowrap">
                        Date
                      </th>
                      <th className="py-2.5 px-3 font-bold whitespace-nowrap">
                        Type
                      </th>
                      <th className="py-2.5 px-3 font-bold whitespace-nowrap">
                        From
                      </th>
                      <th className="py-2.5 px-3 font-bold whitespace-nowrap">
                        To
                      </th>
                      <th className="py-2.5 px-3 text-right font-bold whitespace-nowrap">
                        Amount
                      </th>
                      <th className="py-2.5 px-3 font-bold whitespace-nowrap">
                        Mode
                      </th>
                      <th className="py-2.5 px-3 font-bold whitespace-nowrap">
                        Description
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-blue-100/70 dark:divide-zinc-800 text-xs text-slate-700 dark:text-slate-200">
                    {data.recentActivity.map((tx) => (
                      <tr
                        key={tx.id}
                        className="hover:bg-[#F5F9FF]/70 dark:hover:bg-zinc-800/40 transition-colors"
                      >
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          {format(parseISO(tx.date), "dd/MM/yyyy HH:mm")}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                              tx.transactionType === "INCOME"
                                ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300"
                                : tx.transactionType === "EXPENSE"
                                ? "bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300"
                                : "bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300"
                            }`}
                          >
                            {tx.transactionType}
                          </span>
                        </td>
                        <td className="py-2.5 px-3">{tx.fromAccount}</td>
                        <td className="py-2.5 px-3">{tx.toAccount}</td>
                        <td className="py-2.5 px-3 text-right font-semibold whitespace-nowrap">
                          {formatMoney(tx.amount)}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          {tx.mode}
                        </td>
                        <td className="py-2.5 px-3">{tx.description}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </CardContent>
          </Card>
        </>
      ) : null}
    </div>
  );
}
