"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowUpRight, BarChart3, Calendar, DollarSign, PieChart as PieChartIcon, Truck, Users } from "lucide-react";
import { Bar, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import dynamic from "next/dynamic";
import { usePermissions } from "@/components/PermissionContext";
import { useRegional } from "@/components/RegionalContext";
import TopCustomersCard from "@/components/TopCustomersCard";

const CountryRevenueMap = dynamic(
  () => import("@/components/CountryRevenueMap"),
  {
    ssr: false,
    loading: () => (
      <div className="flex-1 min-h-[250px] sm:min-h-[280px] rounded-xl bg-slate-100/60 dark:bg-slate-900/40 animate-pulse" />
    ),
  }
);
import {
  AccessOverlay, BreakdownDonutCard, FinancialTrendChart, FormDialog, KpiGrid,
  type FinancialTrendMode, type FinancialTrendTabOption, type KpiItem,
} from "@/components/dashboard";
import {
  CustomersOverviewModal, EMPTY_ANALYTICS_DATA, EMPTY_DASHBOARD_DATA, ReceivablesModal, RecentActivityCard,
  type AccountsAnalyticsResponse, type DashboardOverviewData,
} from "@/components/dashboard/shipments/OverviewWidgets";
import { useApiQuery, usePeriodFilter, type DashboardPeriod } from "@/hooks";
import { formatCompact, formatDisplayDate, formatMoney } from "@/lib/core/format";

const RANGE_OPTIONS: Array<{ period: DashboardPeriod; apiRange: string; label: string }> = [
  { period: "month", apiRange: "1m", label: "1m" },
  { period: "last3month", apiRange: "3m", label: "3m" },
  { period: "last6month", apiRange: "6m", label: "6m" },
  { period: "year", apiRange: "1y", label: "1Y" },
  { period: "all", apiRange: "5y", label: "5Y" },
  { period: "custom", apiRange: "custom", label: "Custom" },
];

const ACCOUNTS_TABS: FinancialTrendTabOption[] = [
  { id: "ar_ap", label: "AR & AP" },
  { id: "pnl", label: "P&L Trend" },
  { id: "cashflow", label: "Cash Flow" },
];

const TAB_META = {
  ar_ap: { title: "Accounts Receivable & Payable Trend", subtitle: "Receivable (money owed to you) vs Payable (money you owe)" },
  pnl: { title: "Revenue, Expenses & Net Profit Trend", subtitle: "General ledger performance by period" },
  cashflow: { title: "Monthly Cash Inflow vs Cash Outflow", subtitle: "Actual payment receipts vs disbursements by period" },
} as const;

function GatedSection({
  featureAllowed, permissionAllowed, upgradeMsg, permissionMsg, className = "", children,
}: {
  featureAllowed: boolean; permissionAllowed: boolean; upgradeMsg: string; permissionMsg: string;
  className?: string; children: ReactNode;
}) {
  return (
    <div className={`relative overflow-hidden rounded-2xl ${className}`}>
      {children}
      {!featureAllowed ? (
        <AccessOverlay type="upgrade" message={upgradeMsg} />
      ) : !permissionAllowed ? (
        <AccessOverlay type="permission" message={permissionMsg} />
      ) : null}
    </div>
  );
}

export default function DashboardPage() {
  const router = useRouter();
  const { hasPermission, hasFeature } = usePermissions();
  const { currency: regionalCurrency } = useRegional();

  const [activeTab, setActiveTab] = useState<"shipments" | "payments">("shipments");
  const [accountsChartTab, setAccountsChartTab] = useState<"ar_ap" | "pnl" | "cashflow">("ar_ap");
  const [showReceivableModal, setShowReceivableModal] = useState(false);
  const [showCustomersModal, setShowCustomersModal] = useState(false);
  const [mapFullscreen, setMapFullscreen] = useState(false);

  const pf = usePeriodFilter({ initialPeriod: "month", dateParamFormat: "ymd" });
  const rangeKey = RANGE_OPTIONS.find((o) => o.period === pf.period)?.apiRange ?? "1m";
  const analyticsParams = useMemo(
    () => (rangeKey === "custom" ? { range: "custom", fromDate: pf.queryParams.fromDate, toDate: pf.queryParams.toDate } : { range: rangeKey }),
    [rangeKey, pf.queryParams.fromDate, pf.queryParams.toDate]
  );

  const { data: rawDashboard, loading: dashboardLoading } =
    useApiQuery<DashboardOverviewData>("/api/dashboard", undefined, {
      select: (raw) => ({
        ...EMPTY_DASHBOARD_DATA, ...raw,
        percentageChanges: { ...EMPTY_DASHBOARD_DATA.percentageChanges, ...raw?.percentageChanges },
        accountsData: { ...EMPTY_DASHBOARD_DATA.accountsData, ...raw?.accountsData },
        currentMonthData: { ...EMPTY_DASHBOARD_DATA.currentMonthData, ...raw?.currentMonthData },
      }),
    });

  const { data: rawAnalytics, loading: analyticsLoading, refreshing: analyticsRefreshing } =
    useApiQuery<AccountsAnalyticsResponse>("/api/dashboard/accounts-analytics", analyticsParams, {
      enabled: pf.isReady,
      select: (raw) => ({
        range: raw?.range ?? null,
        monthlyAccountsData: Array.isArray(raw?.monthlyAccountsData) ? raw.monthlyAccountsData : [],
        expenseBreakdown: Array.isArray(raw?.expenseBreakdown) ? raw.expenseBreakdown : [],
        totalExpenses: Number(raw?.totalExpenses || 0),
      }),
    });

  useEffect(() => {
    const ping = () => void fetch("/api/user-activity", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }).catch(() => {});
    ping();
    const id = setInterval(ping, 2 * 60 * 1000);
    return () => clearInterval(id);
  }, []);

  const data = rawDashboard ?? EMPTY_DASHBOARD_DATA;
  const analytics = rawAnalytics ?? EMPTY_ANALYTICS_DATA;
  const currency = data.currency || regionalCurrency || "PKR";

  const canViewRevenue = hasPermission("view_revenue");
  const canViewKpis = hasPermission("view_kpis");
  const canViewCustomers = hasPermission("view_customers");
  const canViewAnalytics = hasPermission("view_analytics");
  const canViewMap = hasPermission("view_map");
  const canViewActivity = hasPermission("view_activity");
  const hasCustomersFeature = hasFeature("customersPage");
  const hasAnalyticsFeature = hasFeature("analytics");
  const hasMapFeature = hasFeature("map");
  const hasActivityFeature = hasFeature("activityLogs");

  const kpiItems = useMemo<KpiItem[]>(() => [
    {
      id: "revenue", title: "Total Revenue", value: `${currency} ${data.totalRevenue.toLocaleString()}`,
      secondaryLabel: "This month", secondaryValue: `${currency} ${(data.currentMonthData.revenue || 0).toLocaleString()}`,
      secondaryPillClassName: "bg-green-100 dark:bg-green-900/20 text-green-700 dark:text-green-300",
      changePct: data.percentageChanges.revenuePercentageChange || 0,
      icon: <DollarSign className="w-5 h-5 sm:w-6 sm:h-6" />, iconBgClass: "bg-gradient-to-r from-green-500 to-emerald-600 text-white",
      restricted: !canViewRevenue ? { type: "permission", message: "You do not have the 'view_revenue' permission to view total earnings." } : undefined,
    },
    {
      id: "receivables", title: "Receivables", value: `${currency} ${data.accountsData.accountsReceivable.toLocaleString()}`,
      secondaryLabel: "This month", secondaryValue: `${currency} ${(data.currentMonthData.accountsReceivable || 0).toLocaleString()}`,
      secondaryPillClassName: "bg-red-100 dark:bg-red-900/20 text-red-700 dark:text-red-300",
      changePct: data.percentageChanges.receivablePercentageChange ?? 0,
      icon: <DollarSign className="w-5 h-5 sm:w-6 sm:h-6" />, iconBgClass: "bg-gradient-to-r from-orange-500 to-red-600 text-white",
      onClick: canViewRevenue ? () => setShowReceivableModal(true) : undefined,
      restricted: !canViewRevenue ? { type: "permission", message: "You do not have the 'view_revenue' permission to view accounts receivables." } : undefined,
    },
    {
      id: "shipments", title: "Total Shipments", value: data.totalShipments.toLocaleString(),
      secondaryLabel: "This month", secondaryValue: (data.currentMonthData.shipments || 0).toLocaleString(),
      secondaryPillClassName: "bg-blue-100 dark:bg-blue-900/20 text-blue-700 dark:text-blue-300",
      changePct: data.percentageChanges.shipmentPercentageChange || 0,
      icon: <Truck className="w-5 h-5 sm:w-6 sm:h-6" />, iconBgClass: "bg-gradient-to-r from-blue-500 to-indigo-600 text-white",
      onClick: canViewKpis ? () => router.push("/dashboard/shipments") : undefined,
      restricted: !canViewKpis ? { type: "permission", message: "You do not have the 'view_kpis' permission to view shipment counts." } : undefined,
    },
    {
      id: "customers", title: "Total Customers", value: data.totalCustomers.toLocaleString(),
      secondaryLabel: "This month", secondaryValue: (data.currentMonthData.customers || 0).toLocaleString(),
      secondaryPillClassName: "bg-purple-100 dark:bg-purple-900/20 text-purple-700 dark:text-purple-300",
      changePct: data.percentageChanges.customerPercentageChange || 0,
      icon: <Users className="w-5 h-5 sm:w-6 sm:h-6" />, iconBgClass: "bg-gradient-to-r from-purple-500 to-pink-600 text-white",
      onClick: hasCustomersFeature && (canViewCustomers || canViewKpis) ? () => setShowCustomersModal(true) : undefined,
      restricted: !hasCustomersFeature
        ? { type: "upgrade", message: "Upgrade to unlock the customer directory metrics." }
        : !canViewCustomers && !canViewKpis
          ? { type: "permission", message: "You do not have the 'view_customers' permission to view customer database statistics." }
          : undefined,
    },
  ], [data, currency, canViewRevenue, canViewKpis, canViewCustomers, hasCustomersFeature, router]);

  const trendSeries = analytics.monthlyAccountsData.length > 0 ? analytics.monthlyAccountsData : accountsChartTab === "ar_ap" ? data.accountsData.monthlyAccountsData : [];
  const countryMapData = useMemo(() => data.revenueByDestination.filter((d) => d.destination && d.destination !== "No Data"), [data.revenueByDestination]);
  const hasCountryData = countryMapData.some((d) => d.revenue > 0 || d.shipments > 0);
  const tabMeta = TAB_META[accountsChartTab];
  const analyticsBusy = analyticsLoading || analyticsRefreshing;

  const rangeSubHeader = (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-xs font-medium text-gray-500 dark:text-gray-400 mr-1">Range</span>
        {RANGE_OPTIONS.map((opt) => (
          <button
            key={opt.apiRange}
            type="button"
            onClick={() => pf.setPeriod(opt.period)}
            className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
              pf.period === opt.period
                ? "bg-slate-200 dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs"
                : "bg-slate-50 dark:bg-slate-900/50 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700/60"
            }`}
          >
            {opt.label}
          </button>
        ))}
        {pf.period === "custom" && (
          <div className="flex flex-wrap items-center gap-1.5 ml-1">
            <input type="date" aria-label="Start date" value={pf.customStartDate} onChange={(e) => pf.setCustomStartDate(e.target.value)} className="h-7 px-2 rounded-md border border-gray-200 dark:border-gray-700 bg-white dark:bg-slate-900 text-xs text-gray-700 dark:text-gray-200" />
            <span className="text-xs text-gray-400">→</span>
            <input type="date" aria-label="End date" value={pf.customEndDate} onChange={(e) => pf.setCustomEndDate(e.target.value)} className="h-7 px-2 rounded-md border border-gray-200 dark:border-gray-700 bg-white dark:bg-slate-900 text-xs text-gray-700 dark:text-gray-200" />
          </div>
        )}
      </div>
      <div className="flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 shrink-0">
        <Calendar className="w-3.5 h-3.5 text-slate-400" />
        <span>
          {analytics.range ? `${formatDisplayDate(analytics.range.from)} → ${formatDisplayDate(analytics.range.to)}` : "Current Month"}
        </span>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-linear-to-br from-slate-50 to-blue-50 dark:from-slate-900 dark:to-slate-800 p-2.5 sm:p-3.5 md:p-4">
      <div className="w-full mx-auto">
        <div className="mb-3">
          <h1 className="text-2xl sm:text-3xl lg:text-4xl font-bold text-gray-800 dark:text-white mb-0.5">
            Dashboard Overview
          </h1>
          <p className="text-xs sm:text-sm text-gray-600 dark:text-gray-300">
            Welcome back! Here&apos;s what&apos;s happening with your logistics business today.
          </p>
        </div>

        <KpiGrid items={kpiItems} columns={4} variant="overview" loading={dashboardLoading} className="gap-3 mb-4" />

        <GatedSection
          featureAllowed={hasAnalyticsFeature}
          permissionAllowed={canViewAnalytics && canViewRevenue}
          upgradeMsg="Upgrade to unlock detailed financial reports & receivables performance analytics."
          permissionMsg="You do not have permission to view detailed financial analytics charts."
          className="mb-4"
        >
          <div className="grid grid-cols-1 xl:grid-cols-3 gap-4 items-stretch">
            <FinancialTrendChart
              data={trendSeries} mode={accountsChartTab} currency={currency} title={tabMeta.title} subtitle={tabMeta.subtitle} tabs={ACCOUNTS_TABS}
              onModeChange={(n: FinancialTrendMode) => { if (n === "ar_ap" || n === "pnl" || n === "cashflow") setAccountsChartTab(n); }}
              subHeader={rangeSubHeader} darkTooltip
              loading={analyticsBusy} height={290} className="xl:col-span-2 rounded-2xl shadow-lg bg-white dark:bg-slate-800/90"
            />
            <BreakdownDonutCard
              items={analytics.expenseBreakdown} total={analytics.totalExpenses}
              title="Expense Breakdown" subtitle="Top operating expense accounts"
              icon={<PieChartIcon className="w-4 h-4 text-rose-600" />}
              headerAction={
                <Link href="/dashboard/accounts/expenses" className="inline-flex items-center gap-0.5 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline shrink-0 mt-0.5">
                  View all <ArrowUpRight className="w-3.5 h-3.5" />
                </Link>
              }
              loading={analyticsBusy} emptyText="No expense entries in selected range."
              onSliceClick={() => router.push("/dashboard/accounts/expenses")}
              className="xl:col-span-1 rounded-2xl shadow-lg bg-white dark:bg-slate-800/90"
            />
          </div>
        </GatedSection>

        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 mb-4 items-stretch">
          <GatedSection
            featureAllowed={hasAnalyticsFeature}
            permissionAllowed={canViewAnalytics && canViewKpis}
            upgradeMsg="Upgrade to unlock interactive delivery rate charts and volumes analytics."
            permissionMsg="You do not have permission to view shipments statistics and charts."
            className="flex flex-col"
          >
            <div className="bg-white dark:bg-slate-800 p-3.5 sm:p-4 rounded-2xl shadow-lg border border-gray-200 dark:border-gray-700 flex flex-col h-full">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-base sm:text-lg font-semibold text-gray-800 dark:text-white">Shipments vs Revenue</h3>
                <BarChart3 className="w-5 h-5 text-indigo-500" />
              </div>
              <div className="flex-1 min-h-[250px] sm:min-h-[280px]">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={data.monthlyShipments} margin={{ top: 5, right: 10, left: -12, bottom: 5 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#374151" opacity={0.1} />
                    <XAxis dataKey="month" stroke="#6B7280" fontSize={12} angle={-45} textAnchor="end" height={60} />
                    <YAxis yAxisId="left" stroke="#6B7280" fontSize={12} />
                    <YAxis yAxisId="right" orientation="right" stroke="#6B7280" fontSize={12} tickFormatter={(v: number) => formatCompact(Number(v || 0))} />
                    <Tooltip
                      contentStyle={{ backgroundColor: "#1F2937", border: "none", borderRadius: "8px", color: "#F9FAFB", fontSize: "12px" }}
                      formatter={(val: unknown, name: unknown) =>
                        name === "Revenue" ? [formatMoney(Number(val || 0), { currency, decimals: 0 }), "Revenue"] : [Number(val || 0).toLocaleString(), "Shipments"]
                      }
                    />
                    <Bar yAxisId="left" dataKey="shipments" name="Shipments" fill="#3B82F6" radius={[4, 4, 0, 0]} />
                    <Line yAxisId="right" type="monotone" dataKey="revenue" name="Revenue" stroke="#10B981" strokeWidth={3} dot={{ r: 3 }} />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </div>
          </GatedSection>

          <GatedSection
            featureAllowed={hasMapFeature}
            permissionAllowed={canViewMap}
            upgradeMsg="Upgrade to unlock real-time shipments geo-mapping tracking."
            permissionMsg="You do not have permission to view shipments interactive tracking maps."
            className="flex flex-col"
          >
            <div className="bg-white dark:bg-slate-800 p-3.5 sm:p-4 rounded-2xl shadow-lg border border-gray-200 dark:border-gray-700 flex flex-col h-full">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-base sm:text-lg font-semibold text-gray-800 dark:text-white">Shipments and Revenue by Country</h3>
                <DollarSign className="w-5 h-5 text-green-500" />
              </div>
              {hasCountryData ? (
                <div className="flex-1 flex flex-col min-h-[250px] sm:min-h-[280px]">
                  <CountryRevenueMap data={countryMapData} onFullscreen={() => setMapFullscreen(true)} />
                </div>
              ) : (
                <div className="h-[250px] flex items-center justify-center text-muted-foreground text-center">
                  <div>
                    <DollarSign className="w-12 h-12 mx-auto mb-2 opacity-30" />
                    <p>No data available</p>
                    <p className="text-sm">Check if you have shipments and invoices in your database</p>
                  </div>
                </div>
              )}
            </div>
          </GatedSection>
        </div>

        <GatedSection
          featureAllowed={hasCustomersFeature && hasAnalyticsFeature}
          permissionAllowed={canViewAnalytics && canViewCustomers}
          upgradeMsg="Upgrade to unlock customer directories and analytics performance tracking."
          permissionMsg="You do not have permission to view top customers chart stats."
          className="mb-4"
        >
          <TopCustomersCard customers={data.topCustomers} currency={currency} />
        </GatedSection>

        <RecentActivityCard
          activeTab={activeTab} onTabChange={setActiveTab} shipments={data.recentShipments} payments={data.recentPayments}
          currency={currency} loading={dashboardLoading} hasActivityFeature={hasActivityFeature} hasActivityPermission={canViewActivity}
        />
      </div>

      <FormDialog open={mapFullscreen} onOpenChange={setMapFullscreen} title="Shipments and Revenue by Country" hideFooter maxWidthClass="sm:max-w-5xl">
        <CountryRevenueMap data={countryMapData} />
      </FormDialog>
      <ReceivablesModal open={showReceivableModal} onOpenChange={setShowReceivableModal} totalReceivable={data.accountsData.accountsReceivable} customers={data.accountsData.receivableCustomers} currency={currency} />
      <CustomersOverviewModal open={showCustomersModal} onOpenChange={setShowCustomersModal} totalCustomers={data.totalCustomers} activeCustomers={data.activeCustomers} inactiveCustomers={data.inactiveCustomers} />
    </div>
  );
}
