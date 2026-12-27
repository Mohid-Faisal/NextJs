"use client";

import { useMemo, useState } from "react";
import { format, parseISO } from "date-fns";
import { ArrowDownRight, ArrowUpRight, BarChart3, Building2, CreditCard, Layers, PieChart as PieChartIcon, Receipt, TrendingDown, Wallet } from "lucide-react";
import { Bar, BarChart, CartesianGrid, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ReportBackButton } from "@/components/ReportBackButton";
import {
  BreakdownDonutCard,
  DataTable,
  FilterBar,
  FinancialTrendChart,
  type DataTableColumn,
} from "@/components/dashboard";
import { REPORT_PERIOD_OPTIONS, useApiQuery, usePeriodFilter, useTableState, type DashboardPeriod } from "@/hooks";
import { formatCompact, formatMoney } from "@/lib/core/format";
import { formatPaymentModeLabel, ReportChartCard } from "@/components/dashboard/reports";

type ScopeOption = "all" | "operating" | "vendor";
type SortField = "date" | "category" | "payee" | "mode" | "amount";

interface ExpenseTx {
  id: number; date: string; category: string; partyType: string; payee: string;
  toVendorId: number | null; mode: string; reference: string; invoice: string; description: string; amount: number;
}
interface GlAccount {
  id: number; code: string; name: string; type: string; debit: number; credit: number; net: number; entryCount: number; sharePct: number;
}
interface ExpenseReportData {
  kpis: {
    totalExpenses: number; operatingExpenses: number; vendorExpenses: number; transactionCount: number;
    averageExpense: number; glTotalExpense: number; changePct: number | null;
  };
  monthlyTrend: Array<{ monthKey: string; month: string; operating: number; vendor: number; total: number; count: number }>;
  categoryBreakdown: Array<{ name: string; amount: number; count: number; sharePct: number }>;
  modeBreakdown: Array<{ mode: string; amount: number; count: number; sharePct: number }>;
  topPayees: Array<{ name: string; type: string; amount: number; count: number; sharePct: number }>;
  glAccounts: GlAccount[];
  filterOptions: { categories: string[]; modes: string[] };
  transactions: ExpenseTx[];
  totalTransactions?: number;
}

const PERIOD_LABELS = Object.fromEntries(REPORT_PERIOD_OPTIONS.map((o) => [o.value, o.label]));
const pctShare = (part: number, total: number) => (total > 0 ? Math.round((part / total) * 1000) / 10 : 0);

export default function ExpensesDetailReportPage() {
  const pf = usePeriodFilter({ initialPeriod: "month", dateParamFormat: "iso" });
  const table = useTableState<SortField>({ initialPageSize: 10, initialSortField: "date", initialSortOrder: "desc" });
  const [scope, setScope] = useState<ScopeOption>("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [modeFilter, setModeFilter] = useState("all");
  const [activeTab, setActiveTab] = useState<"transactions" | "gl">("transactions");

  const queryParams = useMemo(
    () => ({
      period: pf.period, scope, category: categoryFilter, mode: modeFilter,
      search: table.debouncedSearch || undefined,
      page: table.page,
      limit: table.pageSize === "all" ? "all" : table.pageSize,
      sortField: table.sortField,
      sortOrder: table.sortOrder,
      ...(pf.period === "custom" ? pf.queryParams : {}),
    }),
    [pf.period, pf.queryParams, scope, categoryFilter, modeFilter, table.debouncedSearch, table.page, table.pageSize, table.sortField, table.sortOrder]
  );

  const { data, loading, refreshing, error, refetch } = useApiQuery<ExpenseReportData>(
    "/api/accounts/expenses-report", queryParams, { enabled: pf.isReady, staleTimeMs: 30_000 }
  );

  const pageTransactions = data?.transactions ?? [];
  const totalTransactionCount = data?.totalTransactions ?? data?.kpis?.transactionCount ?? pageTransactions.length;

  const fetchAllTransactionsForExport = async (): Promise<ExpenseTx[]> => {
    const sp = new URLSearchParams({
      period: pf.period,
      scope,
      category: categoryFilter,
      mode: modeFilter,
      limit: "all",
      sortField: table.sortField,
      sortOrder: table.sortOrder,
    });
    if (table.debouncedSearch) sp.set("search", table.debouncedSearch);
    if (pf.period === "custom") {
      for (const [k, v] of Object.entries(pf.queryParams)) {
        if (v !== undefined && v !== null && v !== "") sp.set(k, String(v));
      }
    }
    const res = await fetch(`/api/accounts/expenses-report?${sp.toString()}`);
    const json = (await res.json()) as { transactions?: ExpenseTx[] };
    return Array.isArray(json.transactions) ? json.transactions : pageTransactions;
  };
  const topCategoriesBar = useMemo(() => (data?.categoryBreakdown ?? []).slice(0, 8), [data?.categoryBreakdown]);
  const activeGlAccounts = useMemo(() => (data?.glAccounts ?? []).filter((a) => a.debit !== 0 || a.credit !== 0 || a.entryCount > 0), [data?.glAccounts]);

  const kpis = data?.kpis;
  const scopeLabel = scope === "operating" ? "Operating / Direct" : scope === "vendor" ? "Vendor Payments" : "All Expenses";
  const hasActiveFilters = pf.period !== "month" || scope !== "all" || categoryFilter !== "all" || modeFilter !== "all" || table.searchTerm.trim() !== "";
  const operatingShare = pctShare(kpis?.operatingExpenses ?? 0, kpis?.totalExpenses ?? 0);
  const vendorShare = pctShare(kpis?.vendorExpenses ?? 0, kpis?.totalExpenses ?? 0);

  const txColumns: DataTableColumn<ExpenseTx>[] = [
    { id: "date", header: "Date", sortKey: "date", className: "whitespace-nowrap tabular-nums", cell: (t) => format(parseISO(t.date), "dd/MM/yyyy") },
    { id: "category", header: "Category", sortKey: "category", className: "font-medium whitespace-nowrap", cell: (t) => t.category },
    { id: "payee", header: "Payee / Vendor", sortKey: "payee", className: "whitespace-nowrap", cell: (t) => t.payee },
    {
      id: "type", header: "Type",
      cell: (t) => (
        <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${t.partyType === "VENDOR" ? "bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300" : "bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300"}`}>
          {t.partyType === "VENDOR" ? "Vendor" : "Direct"}
        </span>
      ),
    },
    { id: "mode", header: "Mode", sortKey: "mode", className: "whitespace-nowrap", cell: (t) => formatPaymentModeLabel(t.mode) },
    { id: "reference", header: "Reference", className: "whitespace-nowrap text-muted-foreground", cell: (t) => t.reference },
    { id: "description", header: "Description", className: "max-w-[260px] truncate text-muted-foreground", cell: (t) => t.description || "-" },
    { id: "amount", header: "Amount", sortKey: "amount", align: "right", className: "font-semibold text-rose-600 dark:text-rose-400 whitespace-nowrap tabular-nums", cell: (t) => formatMoney(t.amount) },
  ];

  const glColumns: DataTableColumn<GlAccount>[] = [
    { id: "code", header: "Code", className: "font-mono text-muted-foreground", cell: (a) => a.code },
    { id: "name", header: "Account Name", className: "font-medium", cell: (a) => a.name },
    { id: "type", header: "Type", className: "text-muted-foreground", cell: (a) => a.type },
    { id: "entries", header: "Entries", align: "right", className: "tabular-nums", cell: (a) => a.entryCount },
    { id: "debit", header: "Debit", align: "right", className: "tabular-nums", cell: (a) => formatMoney(a.debit) },
    { id: "credit", header: "Credit", align: "right", className: "tabular-nums", cell: (a) => formatMoney(a.credit), footer: <span className="font-bold">Total GL Expenses</span> },
    { id: "net", header: "Net Expense", align: "right", className: "font-semibold text-rose-600 dark:text-rose-400 tabular-nums", cell: (a) => formatMoney(a.net), footer: <span className="font-bold text-rose-600 dark:text-rose-400 tabular-nums">{formatMoney(kpis?.glTotalExpense ?? 0)}</span> },
    { id: "share", header: "Share", align: "right", className: "tabular-nums", cell: (a) => `${a.sharePct}%`, footer: <span className="font-bold">100%</span> },
  ];

  const subtitle = [PERIOD_LABELS[pf.period] || pf.period, scopeLabel, categoryFilter !== "all" ? categoryFilter : null, modeFilter !== "all" ? formatPaymentModeLabel(modeFilter) : null].filter(Boolean).join(" · ");

  return (
    <div className="w-full min-h-full p-3 sm:p-4 lg:p-5 bg-white dark:bg-zinc-900 space-y-4">
      <div className="flex flex-col xl:flex-row justify-between items-start xl:items-center gap-3">
        <div className="min-w-0">
          <h2 className="text-2xl sm:text-3xl lg:text-4xl font-bold text-gray-800 dark:text-white flex items-center gap-2.5 whitespace-nowrap">
            <ReportBackButton />
            <Receipt className="w-7 sm:w-8 h-7 sm:h-8 text-rose-600 shrink-0" />
            Expenses Detail Report
          </h2>
          <p className="text-gray-600 dark:text-gray-400 mt-1 text-xs sm:text-sm truncate">
            Expense breakdown, spending trends, and GL account totals
          </p>
          <p className="text-xs text-blue-600 dark:text-blue-400 mt-0.5 font-medium">{subtitle}</p>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 w-full xl:w-auto xl:shrink-0">
          <div className="rounded-xl border border-rose-200/70 dark:border-rose-900/40 bg-linear-to-br from-rose-50/80 to-white dark:from-rose-950/25 dark:to-zinc-900 px-3 py-2.5 min-w-[148px]">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-rose-700/80 dark:text-rose-300">Total Expenses</p>
              <TrendingDown className="w-3.5 h-3.5 text-rose-600 dark:text-rose-300 shrink-0" />
            </div>
            <p className="text-base sm:text-lg font-bold text-slate-900 dark:text-white mt-0.5 tabular-nums leading-tight">{loading ? "—" : formatMoney(kpis?.totalExpenses ?? 0)}</p>
            <div className="mt-0.5 flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-400 gap-1">
              <span>{kpis?.transactionCount ?? 0} txns</span>
              {kpis?.changePct !== null && kpis?.changePct !== undefined && (
                <span className={`inline-flex items-center font-semibold ${kpis.changePct > 0 ? "text-rose-600 dark:text-rose-400" : "text-emerald-600 dark:text-emerald-400"}`}>
                  {kpis.changePct > 0 ? <ArrowUpRight className="w-3 h-3" /> : <ArrowDownRight className="w-3 h-3" />}
                  {Math.abs(kpis.changePct)}%
                </span>
              )}
            </div>
          </div>
          <div className="rounded-xl border border-amber-200/70 dark:border-amber-900/40 bg-linear-to-br from-amber-50/80 to-white dark:from-amber-950/25 dark:to-zinc-900 px-3 py-2.5 min-w-[140px]">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-amber-700/80 dark:text-amber-300">Operating</p>
              <Wallet className="w-3.5 h-3.5 text-amber-600 dark:text-amber-300 shrink-0" />
            </div>
            <p className="text-base sm:text-lg font-bold text-slate-900 dark:text-white mt-0.5 tabular-nums leading-tight">{loading ? "—" : formatMoney(kpis?.operatingExpenses ?? 0)}</p>
            <p className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">{operatingShare}% of total</p>
          </div>
          <div className="rounded-xl border border-blue-200/70 dark:border-blue-900/40 bg-linear-to-br from-blue-50/80 to-white dark:from-blue-950/25 dark:to-zinc-900 px-3 py-2.5 min-w-[148px]">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-blue-700/80 dark:text-blue-300">Vendor Payments</p>
              <Building2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-300 shrink-0" />
            </div>
            <p className="text-base sm:text-lg font-bold text-slate-900 dark:text-white mt-0.5 tabular-nums leading-tight">{loading ? "—" : formatMoney(kpis?.vendorExpenses ?? 0)}</p>
            <p className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">{vendorShare}% of total</p>
          </div>
          <div className="rounded-xl border border-violet-200/70 dark:border-violet-900/40 bg-linear-to-br from-violet-50/80 to-white dark:from-violet-950/25 dark:to-zinc-900 px-3 py-2.5 min-w-[148px]">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-violet-700/80 dark:text-violet-300">Avg / GL Total</p>
              <Layers className="w-3.5 h-3.5 text-violet-600 dark:text-violet-300 shrink-0" />
            </div>
            <p className="text-base sm:text-lg font-bold text-slate-900 dark:text-white mt-0.5 tabular-nums leading-tight">{loading ? "—" : formatMoney(kpis?.averageExpense ?? 0)}</p>
            <p className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400 tabular-nums truncate">GL: {formatCompact(kpis?.glTotalExpense ?? 0)}</p>
          </div>
        </div>
      </div>

      <FilterBar
        search={table.searchTerm}
        onSearchChange={table.setSearchTerm}
        searchPlaceholder="Search category, vendor, reference, description..."
        period={{
          value: pf.period, onChange: (v) => pf.setPeriod(v as DashboardPeriod), options: REPORT_PERIOD_OPTIONS,
          customStartDate: pf.customStartDate, onCustomStartChange: pf.setCustomStartDate,
          customEndDate: pf.customEndDate, onCustomEndChange: pf.setCustomEndDate,
        }}
        filters={[
          { id: "scope", value: scope, onChange: (v) => setScope(v as ScopeOption), placeholder: "Expense Type", options: [{ value: "all", label: "All Expenses" }, { value: "operating", label: "Operating / Direct" }, { value: "vendor", label: "Vendor Payments" }] },
          { id: "category", value: categoryFilter, onChange: setCategoryFilter, placeholder: "Category", options: [{ value: "all", label: "All Categories" }, ...(data?.filterOptions.categories ?? []).map((c) => ({ value: c, label: c }))] },
          { id: "mode", value: modeFilter, onChange: setModeFilter, placeholder: "Payment Mode", options: [{ value: "all", label: "All Modes" }, ...(data?.filterOptions.modes ?? []).map((m) => ({ value: m, label: formatPaymentModeLabel(m) }))] },
        ]}
        hasActiveFilters={hasActiveFilters}
        onReset={() => { pf.reset(); setScope("all"); setCategoryFilter("all"); setModeFilter("all"); table.setSearchTerm(""); table.setPage(1); }}
        onRefresh={() => void refetch()}
        refreshing={loading || refreshing}
        getExportOptions={async () => {
          const allRows = await fetchAllTransactionsForExport();
          return {
            title: "Expenses Detail Report",
            filename: "expenses_detail",
            headers: ["Date", "Category", "Payee / Vendor", "Mode", "Reference", "Description", "Amount"],
            rows: allRows.map((t) => [format(parseISO(t.date), "dd/MM/yyyy"), t.category, t.payee, formatPaymentModeLabel(t.mode), t.reference, t.description || "-", formatMoney(t.amount)]),
            rightAlignColumns: [6],
            landscape: true,
            summaryItems: [
              { label: "Period", value: PERIOD_LABELS[pf.period] || pf.period },
              { label: "Filter", value: scopeLabel },
              { label: "Transactions", value: kpis?.transactionCount ?? 0 },
              { label: "Total Expenses", value: formatMoney(kpis?.totalExpenses ?? 0) },
            ],
            footerRow: ["Total", "", "", "", "", "", formatMoney(kpis?.totalExpenses ?? 0)],
          };
        }}
      />

      {error && <div className="rounded-xl border border-red-200 dark:border-red-900 bg-red-50/70 dark:bg-red-950/20 p-4 text-sm text-red-700 dark:text-red-300">{error}</div>}

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <FinancialTrendChart mode="expenses" data={data?.monthlyTrend ?? []} loading={loading} title="Monthly Expense Trend" subtitle="Operating / direct expenses vs. vendor payments with total spend line" icon={<BarChart3 className="w-4.5 h-4.5 text-blue-600" />} height={320} className="xl:col-span-2" />
        <BreakdownDonutCard items={data?.categoryBreakdown ?? []} total={kpis?.totalExpenses} maxSlices={7} loading={loading} title="Expense Share by Category" subtitle="Percentage distribution across categories" icon={<PieChartIcon className="w-4.5 h-4.5 text-rose-600" />} onSliceClick={(i) => { if (i.name && i.name !== "Other") setCategoryFilter(i.name); }} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <ReportChartCard title="Top Categories" subtitle="Highest spending categories ranked" icon={<BarChart3 className="w-4 h-4 text-emerald-600" />} loading={loading} empty={topCategoriesBar.length === 0} emptyText="No expense categories found.">
          <div className="h-[240px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={topCategoriesBar} layout="vertical" margin={{ top: 4, right: 52, left: 4, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis type="number" tickFormatter={(v: number) => formatCompact(v)} tick={{ fontSize: 10 }} />
                <YAxis type="category" dataKey="name" width={96} tick={{ fontSize: 10 }} tickFormatter={(v: string) => (v.length > 13 ? `${v.slice(0, 12)}…` : v)} />
                <Tooltip formatter={(value: unknown) => [formatMoney(Number(value || 0)), "Amount"]} />
                <Bar dataKey="amount" fill="#10b981" radius={[0, 4, 4, 0]}>
                  <LabelList dataKey="amount" position="right" formatter={(v: unknown) => formatCompact(Number(v || 0))} style={{ fontSize: 10, fontWeight: 700, fill: "#047857" }} />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ReportChartCard>

        <ReportChartCard title="Payment Modes" subtitle="How expenses were paid" icon={<CreditCard className="w-4 h-4 text-violet-600" />} loading={loading} empty={(data?.modeBreakdown ?? []).length === 0} emptyText="No payment mode data.">
          <div className="h-[240px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={(data?.modeBreakdown ?? []).map((m) => ({ ...m, label: formatPaymentModeLabel(m.mode) }))} margin={{ top: 20, right: 12, left: 0, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="label" tick={{ fontSize: 10 }} />
                <YAxis tickFormatter={(v: number) => formatCompact(v)} tick={{ fontSize: 10 }} width={48} />
                <Tooltip formatter={(value: unknown) => [formatMoney(Number(value || 0)), "Spent"]} />
                <Bar dataKey="amount" fill="#8b5cf6" radius={[4, 4, 0, 0]}>
                  <LabelList dataKey="amount" position="top" formatter={(v: unknown) => formatCompact(Number(v || 0))} style={{ fontSize: 10, fontWeight: 700, fill: "#6d28d9" }} />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ReportChartCard>

        <ReportChartCard title="Top Payees & Vendors" subtitle="Largest recipients of expense outflows" icon={<Building2 className="w-4 h-4 text-amber-600" />} loading={loading} empty={(data?.topPayees ?? []).length === 0} emptyText="No payees found.">
          <div className="space-y-3 h-[240px] overflow-y-auto pr-1">
            {(data?.topPayees ?? []).map((p, idx) => (
              <div key={`${p.type}-${p.name}-${idx}`} className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="font-semibold truncate">{p.name}</span>
                    <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-medium shrink-0 ${p.type === "Vendor" ? "bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300" : "bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300"}`}>
                      {p.type}
                    </span>
                  </div>
                  <span className="font-bold tabular-nums shrink-0">{formatMoney(p.amount)}</span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-zinc-800 overflow-hidden">
                  <div className={`h-full rounded-full ${p.type === "Vendor" ? "bg-blue-500" : "bg-amber-500"}`} style={{ width: `${Math.min(100, Math.max(2, p.sharePct))}%` }} />
                </div>
                <div className="flex justify-between text-[10px] text-muted-foreground">
                  <span>{p.count} transactions</span>
                  <span>{p.sharePct}% share</span>
                </div>
              </div>
            ))}
          </div>
        </ReportChartCard>
      </div>

      <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v === "gl" ? "gl" : "transactions")} className="space-y-3">
        <TabsList className="h-9 bg-slate-100 dark:bg-zinc-800 p-1 rounded-lg">
          <TabsTrigger value="transactions" className="text-xs font-semibold px-3.5 cursor-pointer">Expense Transactions ({totalTransactionCount})</TabsTrigger>
          <TabsTrigger value="gl" className="text-xs font-semibold px-3.5 cursor-pointer">GL Expense Accounts ({activeGlAccounts.length})</TabsTrigger>
        </TabsList>
        <TabsContent value="transactions" className="mt-0">
          <DataTable
            data={pageTransactions}
            columns={txColumns}
            getRowId={(r) => r.id}
            loading={loading}
            sortField={table.sortField}
            sortOrder={table.sortOrder}
            onSort={(f) => table.handleSort(f as SortField)}
            emptyTitle="No expense transactions found"
            emptyDescription="Adjust your period, scope, or search filters."
            pagination={{ page: table.page, totalPages: table.getTotalPages(totalTransactionCount), total: totalTransactionCount, pageSize: table.pageSize, onPageChange: table.setPage, onPageSizeChange: table.setPageSize, entityName: "expenses" }}
          />
        </TabsContent>
        <TabsContent value="gl" className="mt-0">
          <DataTable data={activeGlAccounts} columns={glColumns} getRowId={(a) => a.id} loading={loading} emptyTitle="No GL expense postings" emptyDescription="No GL expense account postings found for this period." />
        </TabsContent>
      </Tabs>
    </div>
  );
}
