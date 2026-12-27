"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { format, parseISO } from "date-fns";
import {
  Activity, ArrowDownLeft, Banknote, BarChart3, Briefcase, Building2, CreditCard,
  DollarSign, FileText, Landmark, Layers, PieChart as PieChartIcon, Printer, Scale, TrendingDown, TrendingUp, Users, Wallet,
} from "lucide-react";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  BreakdownDonutCard, DataTable, FilterBar, FinancialTrendChart, KpiGrid, PageHeader,
  type DataTableColumn, type KpiItem,
} from "@/components/dashboard";
import { REPORT_PERIOD_OPTIONS, useApiQuery, usePeriodFilter, type DashboardPeriod } from "@/hooks";
import { formatCompact, formatMoney } from "@/lib/core/format";
import { printReport } from "@/lib/reportPrint";
import { ReportChartCard } from "@/components/dashboard/reports";

interface PartyRow { id: number; companyName: string; contactPerson: string; balance: number; creditLimit: number }
interface ActivityRow {
  id: number; transactionType: string; category: string; date: string; amount: number;
  fromAccount: string; toAccount: string; mode: string; reference: string; invoice: string; description: string;
}
interface FinancialSummaryData {
  kpis: {
    totalRevenue: number; totalExpense: number; netProfit: number; profitMargin: number;
    cashInflow: number; cashOutflow: number; netCashFlow: number;
    totalReceivables: number; activeDebtorsCount: number; totalPayables: number; activeCreditorsCount: number;
    changes: { revenuePct: number | null; expensePct: number | null; netProfitPct: number | null; netCashFlowPct: number | null };
  };
  balanceSheet: { totalAssets: number; totalLiabilities: number; totalEquity: number; cashAndBankBalance: number; netWorkingPosition: number };
  monthlyTrend: Array<{ monthKey: string; month: string; revenue: number; expenses: number; netProfit: number; cashInflow: number; cashOutflow: number }>;
  expenseBreakdown: Array<{ name: string; amount: number }>;
  paymentModes: Array<{ mode: string; inflow: number; outflow: number; count: number }>;
  invoiceBreakdown: Array<{ status: string; count: number; amount: number }>;
  topReceivables: PartyRow[];
  topPayables: PartyRow[];
  recentActivity: ActivityRow[];
}

const INVOICE_BADGE: Record<string, string> = {
  Paid: "bg-emerald-50 border-emerald-200 text-emerald-700 dark:bg-emerald-950/30 dark:border-emerald-900 dark:text-emerald-300",
  Partial: "bg-amber-50 border-amber-200 text-amber-700 dark:bg-amber-950/30 dark:border-amber-900 dark:text-amber-300",
  Overdue: "bg-rose-50 border-rose-200 text-rose-700 dark:bg-rose-950/30 dark:border-rose-900 dark:text-rose-300",
};

function TopPartiesCard({
  title, label, allHref, allLabel, rows, balanceClass, ledgerBase, emptyText,
}: {
  title: string; label: string; allHref: string; allLabel: string;
  rows: PartyRow[]; balanceClass: string; ledgerBase: string; emptyText: string;
}) {
  const router = useRouter();
  return (
    <Card className="rounded-2xl border border-blue-200/80 dark:border-zinc-800 overflow-hidden min-w-0">
      <div className="px-4 py-3 border-b border-blue-100 dark:border-zinc-800 flex items-center justify-between">
        <h3 className="text-sm font-bold">{title}</h3>
        <button type="button" onClick={() => router.push(allHref)} className="text-xs text-[#0057FF] hover:underline font-semibold cursor-pointer">
          {allLabel} →
        </button>
      </div>
      <CardContent className="p-0 overflow-x-auto min-w-0">
        {rows.length === 0 ? (
          <div className="text-center py-8 text-xs text-muted-foreground">{emptyText}</div>
        ) : (
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 dark:bg-zinc-950 border-b border-blue-100 dark:border-zinc-800">
              <tr>
                <th className="py-2.5 px-3 font-bold">{label}</th>
                <th className="py-2.5 px-3 font-bold">Contact</th>
                <th className="py-2.5 px-3 text-right font-bold">Balance</th>
                <th className="py-2.5 px-3 text-center font-bold">Ledger</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-blue-100/70 dark:divide-zinc-800">
              {rows.map((p) => (
                <tr key={p.id} className="hover:bg-[#F5F9FF]/70 dark:hover:bg-zinc-800/40">
                  <td className="py-2.5 px-3 font-medium">{p.companyName}</td>
                  <td className="py-2.5 px-3 text-muted-foreground">{p.contactPerson}</td>
                  <td className={`py-2.5 px-3 text-right font-semibold whitespace-nowrap tabular-nums ${balanceClass}`}>{formatMoney(p.balance)}</td>
                  <td className="py-2.5 px-3 text-center">
                    <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={() => router.push(`${ledgerBase}/${p.id}`)}>View</Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </CardContent>
    </Card>
  );
}

export default function FinancialSummaryPage() {
  const router = useRouter();
  const pf = usePeriodFilter({ initialPeriod: "last6month", dateParamFormat: "iso" });
  const [chartTab, setChartTab] = useState<"pnl" | "cashflow">("pnl");

  const queryParams = useMemo(() => ({ period: pf.period, ...(pf.period === "custom" ? pf.queryParams : {}) }), [pf.period, pf.queryParams]);
  const { data, loading, refreshing, error, refetch } = useApiQuery<FinancialSummaryData>("/api/accounts/financial-summary", queryParams, { enabled: pf.isReady, staleTimeMs: 30_000 });

  const handlePrint = async () => {
    if (!data) return;
    await printReport({
      title: "Financial Summary & Analytics Report",
      headers: ["Month", "Revenue", "Expenses", "Net Profit", "Cash Inflow", "Cash Outflow"],
      rows: data.monthlyTrend.map((m) => [m.month, formatMoney(m.revenue), formatMoney(m.expenses), formatMoney(m.netProfit), formatMoney(m.cashInflow), formatMoney(m.cashOutflow)]),
      rightAlignColumns: [1, 2, 3, 4, 5],
      summaryItems: [
        { label: "Total Revenue", value: formatMoney(data.kpis.totalRevenue) },
        { label: "Total Expenses", value: formatMoney(data.kpis.totalExpense) },
        { label: "Net Profit", value: `${formatMoney(data.kpis.netProfit)} (${data.kpis.profitMargin.toFixed(1)}%)` },
        { label: "Net Cash Flow", value: formatMoney(data.kpis.netCashFlow) },
        { label: "Receivables (AR)", value: formatMoney(data.kpis.totalReceivables) },
        { label: "Payables (AP)", value: formatMoney(data.kpis.totalPayables) },
      ],
      footerRow: ["Period Total", formatMoney(data.kpis.totalRevenue), formatMoney(data.kpis.totalExpense), formatMoney(data.kpis.netProfit), formatMoney(data.kpis.cashInflow), formatMoney(data.kpis.cashOutflow)],
    });
  };

  const kpiItems: KpiItem[] = data ? [
    { title: "Total Revenue", value: formatMoney(data.kpis.totalRevenue), subtitle: "GL Revenue", changePct: data.kpis.changes.revenuePct, icon: <TrendingUp className="w-5 h-5" />, iconBgClass: "bg-emerald-50 text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-400", onClick: () => router.push("/dashboard/accounts/income-statement") },
    { title: "Total Expenses", value: formatMoney(data.kpis.totalExpense), subtitle: "GL Operating Cost", changePct: data.kpis.changes.expensePct, invertDelta: true, icon: <TrendingDown className="w-5 h-5" />, iconBgClass: "bg-rose-50 text-rose-600 dark:bg-rose-950/40 dark:text-rose-400", onClick: () => router.push("/dashboard/accounts/income-statement") },
    { title: "Net Profit", value: formatMoney(data.kpis.netProfit), valueClassName: data.kpis.netProfit >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400", secondaryLabel: "Margin", secondaryValue: `${data.kpis.profitMargin.toFixed(1)}%`, changePct: data.kpis.changes.netProfitPct, icon: <DollarSign className="w-5 h-5" />, iconBgClass: "bg-blue-50 text-[#0057FF] dark:bg-blue-950/40", onClick: () => router.push("/dashboard/accounts/income-statement") },
    { title: "Net Cash Flow", value: formatMoney(data.kpis.netCashFlow), valueClassName: data.kpis.netCashFlow < 0 ? "text-rose-600 dark:text-rose-400" : undefined, subtitle: `In: ${formatCompact(data.kpis.cashInflow)} · Out: ${formatCompact(data.kpis.cashOutflow)}`, changePct: data.kpis.changes.netCashFlowPct, icon: <Activity className="w-5 h-5" />, iconBgClass: "bg-sky-50 text-sky-600 dark:bg-sky-950/40 dark:text-sky-400", onClick: () => router.push("/dashboard/accounts/payments") },
    { title: "Accounts Receivable (AR)", value: formatMoney(data.kpis.totalReceivables), subtitle: `${data.kpis.activeDebtorsCount} customers with open balance`, icon: <Users className="w-5 h-5" />, iconBgClass: "bg-amber-50 text-amber-600 dark:bg-amber-950/40 dark:text-amber-400", onClick: () => router.push("/dashboard/accounts/customer-balances") },
    { title: "Accounts Payable (AP)", value: formatMoney(data.kpis.totalPayables), subtitle: `${data.kpis.activeCreditorsCount} vendors with open balance`, icon: <Briefcase className="w-5 h-5" />, iconBgClass: "bg-violet-50 text-violet-600 dark:bg-violet-950/40 dark:text-violet-400", onClick: () => router.push("/dashboard/accounts/vendor-balances") },
  ] : [];

  const recentColumns: DataTableColumn<ActivityRow>[] = [
    { id: "date", header: "Date", className: "whitespace-nowrap tabular-nums", cell: (tx) => format(parseISO(tx.date), "dd/MM/yyyy HH:mm") },
    {
      id: "type", header: "Type",
      cell: (tx) => (
        <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${tx.transactionType === "INCOME" ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300" : tx.transactionType === "EXPENSE" ? "bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300" : "bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300"}`}>
          {tx.transactionType}
        </span>
      ),
    },
    { id: "from", header: "From", cell: (tx) => tx.fromAccount },
    { id: "to", header: "To", cell: (tx) => tx.toAccount },
    { id: "amount", header: "Amount", align: "right", className: "font-semibold whitespace-nowrap tabular-nums", cell: (tx) => formatMoney(tx.amount) },
    { id: "mode", header: "Mode", className: "whitespace-nowrap", cell: (tx) => tx.mode },
    { id: "desc", header: "Description", cell: (tx) => tx.description },
  ];

  return (
    <div className="w-full min-h-full p-3 sm:p-4 lg:p-5 bg-slate-50/50 dark:bg-zinc-950 space-y-4">
      <PageHeader
        title="Financial Summary & Analytics"
        description="Centralized logistics finance overview — revenue, profitability, cash flow, receivables & payables"
        icon={<div className="w-10 h-10 rounded-xl bg-[#0057FF]/10 text-[#0057FF] flex items-center justify-center border border-[#0057FF]/20"><BarChart3 className="w-5 h-5" /></div>}
        onRefresh={() => void refetch()}
        refreshing={loading || refreshing}
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => void handlePrint()} disabled={!data || loading} className="h-9 text-xs gap-1.5">
              <Printer className="w-3.5 h-3.5" /> Print
            </Button>
            <Button size="sm" onClick={() => router.push("/dashboard/accounts/income-statement")} className="h-9 text-xs bg-[#0057FF] hover:bg-[#0046CC] text-white gap-1.5">
              <FileText className="w-3.5 h-3.5" /> Income Statement
            </Button>
          </>
        }
        className="mb-2"
      />

      <FilterBar
        period={{
          value: pf.period, onChange: (v) => pf.setPeriod(v as DashboardPeriod), options: REPORT_PERIOD_OPTIONS,
          customStartDate: pf.customStartDate, onCustomStartChange: pf.setCustomStartDate,
          customEndDate: pf.customEndDate, onCustomEndChange: pf.setCustomEndDate,
        }}
        className="mb-2"
      />

      {error && <div className="rounded-xl border border-rose-200 bg-rose-50 dark:bg-rose-950/30 dark:border-rose-900 px-4 py-3 text-sm text-rose-700 dark:text-rose-300">{error}</div>}

      <KpiGrid items={kpiItems} columns={3} loading={loading && !data} skeletonCount={6} className="mb-2" />

      {data && (
        <>
          <Card className="rounded-2xl border border-blue-200/80 dark:border-zinc-800">
            <CardContent className="p-4 sm:p-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
                <div className="flex items-center gap-2">
                  <Scale className="w-4 h-4 text-[#0057FF]" />
                  <h2 className="text-sm font-bold">Balance Sheet &amp; Liquidity Position</h2>
                </div>
                <div className="flex items-center gap-3 text-xs">
                  <button type="button" onClick={() => router.push("/dashboard/accounts/balance-sheet")} className="text-[#0057FF] hover:underline font-semibold cursor-pointer">Open Balance Sheet →</button>
                  <button type="button" onClick={() => router.push("/dashboard/chart-of-accounts")} className="text-muted-foreground hover:text-foreground font-medium cursor-pointer">Chart of Accounts</button>
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                {[
                  { label: "Total Assets", val: data.balanceSheet.totalAssets, Icon: Landmark, color: "text-[#0057FF]" },
                  { label: "Total Liabilities", val: data.balanceSheet.totalLiabilities, Icon: Layers, color: "text-rose-500" },
                  { label: "Total Equity", val: data.balanceSheet.totalEquity, Icon: Building2, color: "text-emerald-500" },
                  { label: "Cash & Bank", val: data.balanceSheet.cashAndBankBalance, Icon: Wallet, color: "text-sky-500" },
                  { label: "Net AR − AP", val: data.balanceSheet.netWorkingPosition, Icon: ArrowDownLeft, color: "text-amber-500", cls: data.balanceSheet.netWorkingPosition >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400" },
                ].map(({ label, val, Icon, color, cls }) => (
                  <div key={label} className="rounded-xl bg-slate-50 dark:bg-zinc-800/50 border border-slate-200/60 dark:border-zinc-800 p-3">
                    <span className="text-[11px] text-muted-foreground font-medium flex items-center gap-1"><Icon className={`w-3.5 h-3.5 ${color}`} /> {label}</span>
                    <p className={`text-base font-bold mt-1 tabular-nums ${cls ?? ""}`}>{formatCompact(val)}</p>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
            <FinancialTrendChart
              mode={chartTab}
              onModeChange={(m) => setChartTab(m === "cashflow" ? "cashflow" : "pnl")}
              tabs={[{ id: "pnl", label: "P&L Trend" }, { id: "cashflow", label: "Cash Flow" }]}
              data={data.monthlyTrend}
              title={chartTab === "pnl" ? "Revenue, Expenses & Net Profit Trend" : "Monthly Cash Inflow vs Cash Outflow"}
              subtitle={chartTab === "pnl" ? "General ledger performance by month" : "Actual payment receipts vs disbursements by month"}
              height={320}
              className="xl:col-span-2"
            />
            <BreakdownDonutCard items={data.expenseBreakdown} maxSlices={5} title="Expense Breakdown" subtitle="Top operating expense accounts" icon={<PieChartIcon className="w-4 h-4 text-[#0057FF]" />} />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <ReportChartCard title="Cash Flow by Payment Mode" icon={<CreditCard className="w-4 h-4 text-[#0057FF]" />} empty={data.paymentModes.length === 0} emptyText="No payments recorded in this period." heightClass="h-[230px]">
              <div className="h-[230px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.paymentModes}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="mode" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} tickFormatter={(v: number) => formatCompact(v)} />
                    <Tooltip formatter={(v: unknown) => formatMoney(Number(v || 0))} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar dataKey="inflow" name="Inflow" fill="#10B981" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="outflow" name="Outflow" fill="#F59E0B" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </ReportChartCard>

            <ReportChartCard
              title="Customer Invoice Status Breakdown"
              icon={<Banknote className="w-4 h-4 text-[#0057FF]" />}
              action={<button type="button" onClick={() => router.push("/dashboard/income/invoices")} className="text-xs text-[#0057FF] hover:underline font-semibold cursor-pointer">View Invoices →</button>}
              empty={data.invoiceBreakdown.length === 0}
              emptyText="No customer invoices found in this period."
              heightClass="h-[180px]"
            >
              <div className="grid grid-cols-2 gap-3 pt-1">
                {data.invoiceBreakdown.map((inv) => (
                  <div key={inv.status} className={`rounded-xl border p-3.5 ${INVOICE_BADGE[inv.status] ?? "bg-slate-50 border-slate-200 dark:bg-zinc-800/50 dark:border-zinc-700"}`}>
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold uppercase tracking-wider">{inv.status}</span>
                      <span className="font-semibold">{inv.count} invoices</span>
                    </div>
                    <p className="text-lg font-bold mt-1.5 tabular-nums">{formatMoney(inv.amount)}</p>
                  </div>
                ))}
              </div>
            </ReportChartCard>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <TopPartiesCard title="Top Customer Receivables" label="Customer" allHref="/dashboard/accounts/customer-balances" allLabel="All Customers" rows={data.topReceivables} balanceClass="text-rose-600 dark:text-rose-400" ledgerBase="/dashboard/accounts/transactions/customer" emptyText="No outstanding customer receivables." />
            <TopPartiesCard title="Top Vendor Payables" label="Vendor" allHref="/dashboard/accounts/vendor-balances" allLabel="All Vendors" rows={data.topPayables} balanceClass="text-amber-600 dark:text-amber-400" ledgerBase="/dashboard/accounts/transactions/vendor" emptyText="No outstanding vendor payables." />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between px-1">
              <h3 className="text-sm font-bold">Recent Financial Transactions</h3>
              <button type="button" onClick={() => router.push("/dashboard/accounts/payments")} className="text-xs text-[#0057FF] hover:underline font-semibold cursor-pointer">View All Transactions →</button>
            </div>
            <DataTable data={data.recentActivity} columns={recentColumns} getRowId={(r) => r.id} emptyTitle="No recent transactions" emptyDescription="No recent transactions in this period." />
          </div>
        </>
      )}
    </div>
  );
}
