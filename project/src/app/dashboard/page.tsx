"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  BarChart3,
  LineChart,
  TrendingUp,
  TrendingDown,
  Users,
  ShoppingCart,
  Truck,
  Package,
  DollarSign,
  Calendar,
  MapPin,
  Activity,
  ArrowUpRight,
  ArrowDownRight,
  ArrowRight,
  Maximize2,
  X,
  PieChart as PieChartIcon,
} from "lucide-react";
import { motion } from "framer-motion";
import Link from "next/link";
import { Lock, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { usePermissions } from "@/components/PermissionContext";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
// Bundle diet: recharts loads on demand (see components/charts.tsx).
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  LineChart as RechartsLineChart,
  Line,
  AreaChart,
  Area,
  RadarChart,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
  Radar,
  Legend,
} from "@/components/charts";
import {
  ComposedChart,
  PieChart as DirectPieChart,
  Pie as DirectPie,
  Cell as DirectCell,
} from "recharts";
import { Country } from "country-state-city";
import { format, parseISO } from "date-fns";
import { getCountryNameFromCode } from "@/lib/utils";
import { getTrackingUrl } from "@/lib/tracking-links";
import CountryRevenueMap from "@/components/CountryRevenueMap";

function truncateName(name: string | null | undefined, maxLen: number): string {
  if (!name) return "N/A";
  return name.length > maxLen ? `${name.slice(0, maxLen)}…` : name;
}

function getInitials(name: string | null | undefined): string {
  if (!name) return "?";
  const clean = name.trim().replace(/\s+/g, " ");
  const parts = clean.split(" ");
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return parts[0].slice(0, 2).toUpperCase();
}

/** Compact Y-axis for large currency-style values (e.g. 80M, 1.2B). */
function formatAccountsTrendAxis(value: number): string {
  if (value === 0 || !Number.isFinite(value)) return "0";
  const abs = Math.abs(value);
  if (abs >= 1_000_000_000) {
    const n = value / 1_000_000_000;
    const s =
      Math.abs(n) >= 100 || Math.abs(n % 1) < 1e-6
        ? n.toFixed(0)
        : n.toFixed(1);
    return `${s}B`;
  }
  if (abs >= 1_000_000) {
    const n = value / 1_000_000;
    const s =
      Math.abs(n) >= 100 || Math.abs(n % 1) < 1e-6
        ? n.toFixed(0)
        : n.toFixed(1);
    return `${s}M`;
  }
  if (abs >= 1_000) {
    const n = value / 1_000;
    const s =
      Math.abs(n) >= 100 || Math.abs(n % 1) < 1e-6
        ? n.toFixed(0)
        : n.toFixed(1);
    return `${s}K`;
  }
  return value.toLocaleString();
}

// Active slice renderer for the country pie chart: slightly larger with white border.
const DashboardAccessPlaceholder = ({ 
  type, 
  message, 
  title = "Access Restricted"
}: { 
  type: "permission" | "upgrade";
  message: string;
  title?: string;
}) => {
  return (
    <div className="absolute inset-0 bg-white/75 dark:bg-slate-900/80 backdrop-blur-[6px] rounded-2xl flex flex-col items-center justify-center text-center p-6 z-10 border border-slate-100 dark:border-slate-800 transition-all duration-300">
      <div className={`w-12 h-12 rounded-xl flex items-center justify-center mb-3 shadow-xs ${
        type === "permission" 
          ? "bg-red-50 dark:bg-red-950/20 text-red-500" 
          : "bg-indigo-50 dark:bg-indigo-950/20 text-indigo-500 animate-pulse"
      }`}>
        {type === "permission" ? <Lock className="w-5 h-5" /> : <Sparkles className="w-5 h-5" />}
      </div>
      <h4 className="font-bold text-sm text-gray-900 dark:text-white">{title}</h4>
      <p className="text-[11px] text-gray-550 dark:text-gray-400 mt-1 max-w-[240px] leading-relaxed">
        {message}
      </p>
      {type === "upgrade" && (
        <Link href="/dashboard/settings/billing">
          <Button size="sm" className="mt-3.5 bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold h-8 px-3 rounded-lg shadow-sm flex items-center gap-1">
            Upgrade Plan <ArrowUpRight className="w-3.5 h-3.5" />
          </Button>
        </Link>
      )}
    </div>
  );
};

const DashboardPage = () => {
  const router = useRouter();
  const { hasPermission, hasFeature } = usePermissions();
  const [activeTab, setActiveTab] = useState<'shipments' | 'payments'>('shipments');
  const [showReceivableModal, setShowReceivableModal] = useState(false);
  const [showCustomersModal, setShowCustomersModal] = useState(false);
  const [selectedCountryIso, setSelectedCountryIso] = useState<string | null>(null);
  const [mapFullscreen, setMapFullscreen] = useState(false);
  const [data, setData] = useState({
    currency: "PKR",
    totalShipments: 0,
    totalUsers: 0,
    totalCustomers: 0,
    activeCustomers: 0,
    inactiveCustomers: 0,
    totalRevenue: 0,
    newOrders: 0,
    monthlyEarnings: [] as { month: string; earnings: number }[],
    recentShipments: [] as {
      id: number;
      trackingId: string;
      invoiceNumber: string;
      senderName: string;
      recipientName: string;
      destination: string;
      originCity?: string;
      originCountry?: string;
      destinationCity?: string;
      destinationCountry?: string;
      totalCost: number;
      status: string;
      invoiceStatus: string;
      shippingMode?: string | null;
      packaging: string;
      amount: number;
      totalWeight: number;
      length?: number;
      width?: number;
      height?: number;
      calculatedValues?: unknown;
      deliveryTime?: string | null;
      shipmentDate: Date;
      createdAt: string;
      serviceMode?: string | null;
    }[],
    recentPayments: [] as {
      id: number;
      type: string;
      amount: number;
      description: string;
      reference: string;
      invoice: string;
      partyName: string;
      partyType: string;
      category?: string;
      paymentMode?: string;
      createdAt: string;
    }[],
    // Real data from database
    shipmentStatusDistribution: [] as { status: string; count: number; color: string }[],
    revenueByDestination: [] as { destination: string; revenue: number; shipments: number }[],
    monthlyShipments: [] as { month: string; shipments: number; revenue: number }[],
    topDestinations: [] as { destination: string; shipments: number; revenue: number }[],
    performanceMetrics: {
      deliveryRate: 0,
      avgDeliveryTime: 0,
      customerSatisfaction: 0,
      revenueGrowth: 0,
    },
    growthMetrics: {
      shipmentGrowth: 0,
      customerGrowth: 0,
    },
    percentageChanges: {
      shipmentPercentageChange: 0,
      customerPercentageChange: 0,
      revenuePercentageChange: 0,
      receivablePercentageChange: 0,
    },
    accountsData: {
      accountsReceivable: 0,
      accountsPayable: 0,
      receivableCustomers: [] as { customer: string; shipments: number; totalSpent: number; avgOrderValue: number; currentBalance: number; lastShipmentDate: string | null }[],
      monthlyAccountsData: [] as { month: string; receivable: number; payable: number }[],
    },
    currentMonthData: {
      revenue: 0,
      shipments: 0,
      accountsReceivable: 0,
      customers: 0,
    },
    customerDestinationMap: [] as { customer: string; destination: string; shipments: number }[],
    topCustomers: [] as { customer: string; shipments: number; totalSpent: number; avgOrderValue: number; currentBalance: number; lastShipmentDate: string | null }[],
    deliveriesByCountry: [] as { country: string; deliveries: number }[],
  });

  const currentYear = new Date().getFullYear();

  type AccountsRangeKey = "1m" | "3m" | "6m" | "1y" | "5y" | "max" | "custom";
  const [accountsRange, setAccountsRange] = useState<AccountsRangeKey>("max");
  const [accountsChartTab, setAccountsChartTab] = useState<"ar_ap" | "pnl" | "cashflow">("ar_ap");
  const [customRangeFrom, setCustomRangeFrom] = useState("");
  const [customRangeTo, setCustomRangeTo] = useState("");
  const [accountsAnalytics, setAccountsAnalytics] = useState<{
    range: { from: string; to: string } | null;
    monthlyAccountsData: {
      month: string;
      receivable: number;
      payable: number;
      revenue: number;
      expenses: number;
      netProfit: number;
      cashInflow: number;
      cashOutflow: number;
    }[];
    expenseBreakdown: { name: string; amount: number }[];
    totalExpenses: number;
  }>({
    range: null,
    monthlyAccountsData: [],
    expenseBreakdown: [],
    totalExpenses: 0,
  });
  const [accountsAnalyticsLoading, setAccountsAnalyticsLoading] = useState(false);

  const EXPENSE_COLORS = [
    "#0057FF",
    "#0EA5E9",
    "#10B981",
    "#F59E0B",
    "#8B5CF6",
    "#F43F5E",
    "#64748B",
  ];

  const formatCompactAmount = (value: number) => {
    const abs = Math.abs(value);
    const sign = value < 0 ? "-" : "";
    if (abs >= 1_000_000_000) return `${sign}${(abs / 1_000_000_000).toFixed(2)}B`;
    if (abs >= 1_000_000) return `${sign}${(abs / 1_000_000).toFixed(2)}M`;
    if (abs >= 1_000) return `${sign}${(abs / 1_000).toFixed(1)}K`;
    return `${sign}${abs.toFixed(0)}`;
  };

  useEffect(() => {
    if (accountsRange === "custom" && (!customRangeFrom || !customRangeTo)) {
      return;
    }
    let cancelled = false;
    const loadAccountsAnalytics = async () => {
      try {
        setAccountsAnalyticsLoading(true);
        const params = new URLSearchParams({ range: accountsRange });
        if (accountsRange === "custom" && customRangeFrom && customRangeTo) {
          const [sy, sm, sd] = customRangeFrom.split("-").map(Number);
          const [ey, em, ed] = customRangeTo.split("-").map(Number);
          params.set("fromDate", new Date(sy, sm - 1, sd, 0, 0, 0, 0).toISOString());
          params.set("toDate", new Date(ey, em - 1, ed, 23, 59, 59, 999).toISOString());
        }
        const res = await fetch(`/api/dashboard/accounts-analytics?${params}`);
        if (!res.ok) return;
        const json = await res.json();
        if (!cancelled) {
          setAccountsAnalytics({
            range: json.range ?? null,
            monthlyAccountsData: Array.isArray(json.monthlyAccountsData) ? json.monthlyAccountsData : [],
            expenseBreakdown: Array.isArray(json.expenseBreakdown) ? json.expenseBreakdown : [],
            totalExpenses: Number(json.totalExpenses || 0),
          });
        }
      } catch (err) {
        console.error("Failed to fetch accounts analytics:", err);
      } finally {
        if (!cancelled) setAccountsAnalyticsLoading(false);
      }
    };
    loadAccountsAnalytics();
    return () => {
      cancelled = true;
    };
  }, [accountsRange, customRangeFrom, customRangeTo]);

  useEffect(() => {
    const fetchData = async () => {
      try {
        const res = await fetch("/api/dashboard");
        const json = await res.json();
        
        console.log('Dashboard Page - Received Data:', json);
        console.log('Chart Data Check:', {
          revenueByDestination: json.revenueByDestination,
          topDestinations: json.topDestinations,
          customerDestinationMap: json.customerDestinationMap
        });
        
        // Use real data directly from the API
        setData(json);
        
        // Initialize selected country to first country
        if (json.revenueByDestination && json.revenueByDestination.length > 0) {
          const first = json.revenueByDestination
            .filter((d: any) => d.destination && d.destination !== "No Data" && d.revenue > 0)
            .slice(0, 1)[0];
          if (first) {
            setSelectedCountryIso(first.destination);
          }
        }
      } catch (error) {
        console.error("Error fetching dashboard data", error);
      }
    };
    fetchData();

    // Set up user activity tracking
    const trackUserActivity = async () => {
      try {
        // Session cookie is httpOnly — the server resolves identity itself.
        const response = await fetch("/api/user-activity", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({}),
        });

        if (!response.ok) {
          console.log("Activity update failed:", response.status);
        }
      } catch (error) {
        console.error("Error tracking user activity:", error);
      }
    };

    // Track activity immediately
    trackUserActivity();

    // Set up periodic activity tracking (every 2 minutes)
    const activityInterval = setInterval(trackUserActivity, 2 * 60 * 1000);

    // Cleanup interval on unmount
    return () => clearInterval(activityInterval);
  }, []);


  const COLORS = ['#0088FE', '#00C49F', '#FFBB28', '#FF8042', '#8884D8', '#FF6B9D', '#C77DFF', '#FFA500', '#00CED1', '#FF1493', '#32CD32', '#FF4500'];

  return (
    <div className="min-h-screen bg-linear-to-br from-slate-50 to-blue-50 dark:from-slate-900 dark:to-slate-800 p-3 sm:p-4 md:p-6">
      <div className="max-w-[95%] xl:max-w-[98%] 2xl:max-w-[99%] mx-auto">
        {/* Header */}
        <motion.div
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6 }}
          className="mb-6 md:mb-8"
        >
          <h1 className="text-2xl sm:text-3xl md:text-4xl font-bold text-gray-800 dark:text-white mb-2">
            Dashboard Overview
          </h1>
          <p className="text-sm sm:text-base text-gray-600 dark:text-gray-300">
            Welcome back! Here's what's happening with your logistics business today.
          </p>
        </motion.div>

        {/* Key Metrics Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 md:gap-6 mb-6 md:mb-8 items-stretch">
          <div className="relative overflow-hidden rounded-xl h-full">
            <MetricCard
              title="Total Revenue"
              value={`${data.currency} ${data.totalRevenue.toLocaleString()}`}
              change={data.percentageChanges?.revenuePercentageChange || 0}
              icon={<DollarSign className="w-5 h-5 sm:w-6 sm:h-6" />}
              bgColor="bg-gradient-to-r from-green-500 to-emerald-600"
              iconColor="text-white"
              currentMonth={`${data.currency} ${(data.currentMonthData?.revenue || 0).toLocaleString()}`}
            />
            {!hasPermission("view_revenue") ? (
              <DashboardAccessPlaceholder type="permission" message="You do not have the 'view_revenue' permission to view total earnings." />
            ) : null}
          </div>

          <div className="relative overflow-hidden rounded-xl h-full">
            <MetricCard
              title="Receivables"
              value={`${data.currency} ${data.accountsData.accountsReceivable.toLocaleString()}`}
              change={data.percentageChanges?.receivablePercentageChange ?? 0}
              icon={<DollarSign className="w-5 h-5 sm:w-6 sm:h-6" />}
              bgColor="bg-gradient-to-r from-orange-500 to-red-600"
              iconColor="text-white"
              onClick={hasPermission("view_revenue") ? () => setShowReceivableModal(true) : undefined}
              currentMonth={`${data.currency} ${(data.currentMonthData?.accountsReceivable || 0).toLocaleString()}`}
            />
            {!hasPermission("view_revenue") ? (
              <DashboardAccessPlaceholder type="permission" message="You do not have the 'view_revenue' permission to view accounts receivables." />
            ) : null}
          </div>

          <div className="relative overflow-hidden rounded-xl h-full">
            <MetricCard
              title="Total Shipments"
              value={data.totalShipments.toLocaleString()}
              change={data.percentageChanges?.shipmentPercentageChange || 0}
              icon={<Truck className="w-5 h-5 sm:w-6 sm:h-6" />}
              bgColor="bg-gradient-to-r from-blue-500 to-indigo-600"
              iconColor="text-white"
              currentMonth={(data.currentMonthData?.shipments || 0).toLocaleString()}
            />
            {!hasPermission("view_kpis") && (
              <DashboardAccessPlaceholder type="permission" message="You do not have the 'view_kpis' permission to view shipment counts." />
            )}
          </div>

          <div className="relative overflow-hidden rounded-xl h-full">
            <MetricCard
              title="Total Customers"
              value={data.totalCustomers.toLocaleString()}
              change={data.percentageChanges?.customerPercentageChange || 0}
              icon={<Users className="w-5 h-5 sm:w-6 sm:h-6" />}
              bgColor="bg-gradient-to-r from-purple-500 to-pink-600"
              iconColor="text-white"
              onClick={hasFeature("customersPage") && (hasPermission("view_customers") || hasPermission("view_kpis")) ? () => setShowCustomersModal(true) : undefined}
              currentMonth={(data.currentMonthData?.customers || 0).toLocaleString()}
            />
            {!hasFeature("customersPage") ? (
              <DashboardAccessPlaceholder type="upgrade" message="Upgrade to unlock the customer directory metrics." />
            ) : (!hasPermission("view_customers") && !hasPermission("view_kpis")) ? (
              <DashboardAccessPlaceholder type="permission" message="You do not have the 'view_customers' permission to view customer database statistics." />
            ) : null}
          </div>
        </div>
        {/* Combined Accounts Analytics Trend + Expense Breakdown with Date Range */}
        <div className="mb-6 md:mb-8 relative overflow-hidden rounded-2xl">
          <div className="grid grid-cols-1 xl:grid-cols-3 gap-5 items-stretch">
            {/* Left 2/3: AR & AP / P&L Trend / Cash Flow */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.1 }}
              className="xl:col-span-2 bg-white dark:bg-slate-800/90 border border-gray-200 dark:border-gray-700 rounded-2xl shadow-lg p-4 sm:p-5 flex flex-col"
            >
              {/* Card Heading + Chart Type Tabs */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-base sm:text-lg font-semibold text-gray-800 dark:text-white">
                    {accountsChartTab === "ar_ap"
                      ? "Accounts Receivable & Payable Trend"
                      : accountsChartTab === "pnl"
                      ? "Revenue, Expenses & Net Profit Trend"
                      : "Monthly Cash Inflow vs Cash Outflow"}
                  </h3>
                  <p className="text-xs text-gray-500 dark:text-gray-400">
                    {accountsChartTab === "ar_ap"
                      ? "Receivable (money owed to you) vs Payable (money you owe)"
                      : accountsChartTab === "pnl"
                      ? "General ledger performance by period"
                      : "Actual payment receipts vs disbursements by period"}
                  </p>
                </div>

                <div className="inline-flex rounded-lg bg-slate-100 dark:bg-slate-900/70 p-1 self-start sm:self-auto shrink-0">
                  {(
                    [
                      { key: "ar_ap", label: "AR & AP" },
                      { key: "pnl", label: "P&L Trend" },
                      { key: "cashflow", label: "Cash Flow" },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setAccountsChartTab(tab.key)}
                      className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                        accountsChartTab === tab.key
                          ? "bg-white dark:bg-slate-800 text-[#0057FF] shadow-xs"
                          : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Range & Date Display Beneath Heading */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 mt-3 mb-4 pb-3 border-b border-gray-100 dark:border-gray-700/70">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs font-medium text-gray-500 dark:text-gray-400 mr-1">
                    Range
                  </span>
                  {(
                    [
                      { key: "1m", label: "1m" },
                      { key: "3m", label: "3m" },
                      { key: "6m", label: "6m" },
                      { key: "1y", label: "1Y" },
                      { key: "5y", label: "5Y" },
                      { key: "max", label: "Max" },
                      { key: "custom", label: "Custom" },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => setAccountsRange(opt.key)}
                      className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                        accountsRange === opt.key
                          ? "bg-slate-200 dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs"
                          : "bg-slate-50 dark:bg-slate-900/50 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700/60"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                  {accountsRange === "custom" && (
                    <div className="flex flex-wrap items-center gap-1.5 ml-1">
                      <input
                        type="date"
                        value={customRangeFrom}
                        onChange={(e) => setCustomRangeFrom(e.target.value)}
                        className="h-7 px-2 rounded-md border border-gray-200 dark:border-gray-700 bg-white dark:bg-slate-900 text-xs text-gray-700 dark:text-gray-200"
                      />
                      <span className="text-xs text-gray-400">→</span>
                      <input
                        type="date"
                        value={customRangeTo}
                        onChange={(e) => setCustomRangeTo(e.target.value)}
                        className="h-7 px-2 rounded-md border border-gray-200 dark:border-gray-700 bg-white dark:bg-slate-900 text-xs text-gray-700 dark:text-gray-200"
                      />
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 shrink-0">
                  <Calendar className="w-3.5 h-3.5 text-slate-400" />
                  {accountsAnalytics.range ? (
                    <span>
                      {format(parseISO(accountsAnalytics.range.from), "MMM d, yyyy")} →{" "}
                      {format(parseISO(accountsAnalytics.range.to), "MMM d, yyyy")}
                    </span>
                  ) : (
                    <span>Last 12 Months</span>
                  )}
                </div>
              </div>

              {/* Active Trend Chart */}
              <div className="flex-1 min-h-[260px]">
                <ResponsiveContainer width="100%" height={275}>
                  {accountsChartTab === "ar_ap" ? (
                    <AreaChart
                      data={
                        accountsAnalytics.monthlyAccountsData.length > 0
                          ? accountsAnalytics.monthlyAccountsData
                          : data.accountsData?.monthlyAccountsData || []
                      }
                      margin={{ top: 8, right: 12, left: 4, bottom: 4 }}
                    >
                      <defs>
                        <linearGradient id="colorReceivable" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#10B981" stopOpacity={0.75} />
                          <stop offset="95%" stopColor="#10B981" stopOpacity={0.08} />
                        </linearGradient>
                        <linearGradient id="colorPayable" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#EF4444" stopOpacity={0.75} />
                          <stop offset="95%" stopColor="#EF4444" stopOpacity={0.08} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="#374151" opacity={0.1} />
                      <XAxis dataKey="month" stroke="#6B7280" fontSize={11} />
                      <YAxis
                        stroke="#6B7280"
                        fontSize={11}
                        width={52}
                        tickFormatter={formatAccountsTrendAxis}
                        tickMargin={6}
                      />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: "#1F2937",
                          border: "none",
                          borderRadius: "8px",
                          color: "#F9FAFB",
                          fontSize: "12px",
                        }}
                        formatter={(value: any, name: any) => {
                          const n = typeof value === "number" ? value : Number(value);
                          return [
                            `${data.currency} ${n.toLocaleString()}`,
                            name === "receivable" ? "Receivable" : "Payable",
                          ];
                        }}
                      />
                      <Legend
                        wrapperStyle={{ fontSize: "12px" }}
                        formatter={(value: string) =>
                          value === "receivable" ? "Receivable" : "Payable"
                        }
                      />
                      <Area
                        type="monotone"
                        dataKey="receivable"
                        stroke="#10B981"
                        strokeWidth={2.5}
                        fill="url(#colorReceivable)"
                        name="receivable"
                      />
                      <Area
                        type="monotone"
                        dataKey="payable"
                        stroke="#EF4444"
                        strokeWidth={2.5}
                        fill="url(#colorPayable)"
                        name="payable"
                      />
                    </AreaChart>
                  ) : accountsChartTab === "pnl" ? (
                    <ComposedChart
                      data={accountsAnalytics.monthlyAccountsData}
                      margin={{ top: 8, right: 12, left: 4, bottom: 4 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#374151" opacity={0.1} />
                      <XAxis dataKey="month" stroke="#6B7280" fontSize={11} />
                      <YAxis
                        stroke="#6B7280"
                        fontSize={11}
                        width={52}
                        tickFormatter={formatAccountsTrendAxis}
                        tickMargin={6}
                      />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: "#1F2937",
                          border: "none",
                          borderRadius: "8px",
                          color: "#F9FAFB",
                          fontSize: "12px",
                        }}
                        formatter={(value: any) =>
                          `${data.currency} ${Number(value).toLocaleString()}`
                        }
                      />
                      <Legend wrapperStyle={{ fontSize: "12px" }} />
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
                  ) : (
                    <AreaChart
                      data={accountsAnalytics.monthlyAccountsData}
                      margin={{ top: 8, right: 12, left: 4, bottom: 4 }}
                    >
                      <defs>
                        <linearGradient id="colorInflow" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#10B981" stopOpacity={0.75} />
                          <stop offset="95%" stopColor="#10B981" stopOpacity={0.08} />
                        </linearGradient>
                        <linearGradient id="colorOutflow" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#F59E0B" stopOpacity={0.75} />
                          <stop offset="95%" stopColor="#F59E0B" stopOpacity={0.08} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="#374151" opacity={0.1} />
                      <XAxis dataKey="month" stroke="#6B7280" fontSize={11} />
                      <YAxis
                        stroke="#6B7280"
                        fontSize={11}
                        width={52}
                        tickFormatter={formatAccountsTrendAxis}
                        tickMargin={6}
                      />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: "#1F2937",
                          border: "none",
                          borderRadius: "8px",
                          color: "#F9FAFB",
                          fontSize: "12px",
                        }}
                        formatter={(value: any) =>
                          `${data.currency} ${Number(value).toLocaleString()}`
                        }
                      />
                      <Legend wrapperStyle={{ fontSize: "12px" }} />
                      <Area
                        type="monotone"
                        dataKey="cashInflow"
                        name="Cash Inflow"
                        stroke="#10B981"
                        strokeWidth={2.5}
                        fill="url(#colorInflow)"
                      />
                      <Area
                        type="monotone"
                        dataKey="cashOutflow"
                        name="Cash Outflow"
                        stroke="#F59E0B"
                        strokeWidth={2.5}
                        fill="url(#colorOutflow)"
                      />
                    </AreaChart>
                  )}
                </ResponsiveContainer>
              </div>
            </motion.div>

            {/* Right 1/3: Expense Breakdown */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.2 }}
              className="xl:col-span-1 bg-white dark:bg-slate-800/90 border border-gray-200 dark:border-gray-700 rounded-2xl shadow-lg p-4 sm:p-5 flex flex-col"
            >
              <div className="mb-3">
                <h3 className="text-base font-semibold text-gray-800 dark:text-white flex items-center gap-1.5">
                  <PieChartIcon className="w-4 h-4 text-[#0057FF]" />
                  Expense Breakdown
                </h3>
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  Top operating expense accounts
                </p>
              </div>

              {accountsAnalyticsLoading ? (
                <div className="flex-1 flex items-center justify-center min-h-[240px]">
                  <div className="w-28 h-28 rounded-full border-4 border-slate-200 dark:border-slate-700 border-t-[#0057FF] animate-spin" />
                </div>
              ) : accountsAnalytics.expenseBreakdown.length === 0 ? (
                <div className="flex-1 flex items-center justify-center text-xs text-gray-400 min-h-[240px]">
                  No expense entries in selected range.
                </div>
              ) : (
                <div className="flex-1 flex flex-col justify-between gap-3">
                  <div className="h-[190px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <DirectPieChart>
                        <DirectPie
                          data={accountsAnalytics.expenseBreakdown.map((item, idx) => ({
                            ...item,
                            fill: EXPENSE_COLORS[idx % EXPENSE_COLORS.length],
                          }))}
                          dataKey="amount"
                          nameKey="name"
                          innerRadius={50}
                          outerRadius={78}
                          paddingAngle={2}
                        >
                          {accountsAnalytics.expenseBreakdown.map((_, idx) => (
                            <DirectCell
                              key={idx}
                              fill={EXPENSE_COLORS[idx % EXPENSE_COLORS.length]}
                            />
                          ))}
                        </DirectPie>
                        <Tooltip
                          formatter={(value: any) =>
                            `${data.currency} ${Number(value).toLocaleString()}`
                          }
                        />
                      </DirectPieChart>
                    </ResponsiveContainer>
                  </div>
                  <div className="space-y-2">
                    {accountsAnalytics.expenseBreakdown.slice(0, 5).map((item, idx) => {
                      const pct =
                        accountsAnalytics.totalExpenses > 0
                          ? (item.amount / accountsAnalytics.totalExpenses) * 100
                          : 0;
                      return (
                        <div
                          key={item.name}
                          className="flex items-center justify-between gap-2 text-xs"
                        >
                          <span className="flex items-center gap-2 truncate text-gray-700 dark:text-gray-200 font-medium">
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{
                                backgroundColor:
                                  EXPENSE_COLORS[idx % EXPENSE_COLORS.length],
                              }}
                            />
                            <span className="truncate">{item.name}</span>
                          </span>
                          <span className="font-semibold text-gray-900 dark:text-white whitespace-nowrap">
                            {formatCompactAmount(item.amount)} ({pct.toFixed(0)}%)
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </motion.div>
          </div>

          {!hasFeature("analytics") ? (
            <DashboardAccessPlaceholder
              type="upgrade"
              message="Upgrade to unlock detailed financial reports & receivables performance analytics."
            />
          ) : !hasPermission("view_analytics") || !hasPermission("view_revenue") ? (
            <DashboardAccessPlaceholder
              type="permission"
              message="You do not have permission to view detailed financial analytics charts."
            />
          ) : null}
        </div>
{/* Additional Charts */}
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 sm:gap-6 md:gap-8 mb-6 md:mb-8 items-stretch">
          {/* Monthly Shipments vs Revenue */}
          <div className="relative overflow-hidden rounded-xl flex flex-col">
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.3 }}
              className="bg-white dark:bg-slate-800 p-4 sm:p-6 rounded-xl sm:rounded-2xl shadow-lg border border-gray-200 dark:border-gray-700 flex flex-col h-full"
            >
              <div className="flex items-center justify-between mb-4 sm:mb-6">
                <h3 className="text-base sm:text-lg font-semibold text-gray-800 dark:text-white">
                  Shipments vs Revenue
                </h3>
                <BarChart3 className="w-4 h-4 sm:w-5 sm:h-5 text-indigo-500" />
              </div>
              <div className="flex-1 min-h-[300px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.monthlyShipments} margin={{ top: 5, right: 10, left: -20, bottom: 5 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#374151" opacity={0.1} />
                    <XAxis
                      dataKey="month"
                      stroke="#6B7280"
                      fontSize={12}
                      angle={-45}
                      textAnchor="end"
                      height={60}
                    />
                    <YAxis yAxisId="left" stroke="#6B7280" fontSize={12} />
                    <YAxis yAxisId="right" orientation="right" stroke="#6B7280" fontSize={12} />
                    <Tooltip 
                      contentStyle={{ 
                        backgroundColor: '#1F2937', 
                        border: 'none', 
                        borderRadius: '8px',
                        color: '#F9FAFB',
                        fontSize: '12px'
                      }}
                    />
                    <Bar yAxisId="left" dataKey="shipments" fill="#3B82F6" radius={[4, 4, 0, 0]} />
                    <Line yAxisId="right" type="monotone" dataKey="revenue" stroke="#10B981" strokeWidth={3} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </motion.div>
            {!hasFeature("analytics") ? (
              <DashboardAccessPlaceholder type="upgrade" message="Upgrade to unlock interactive delivery rate charts and volumes analytics." />
            ) : (!hasPermission("view_analytics") || !hasPermission("view_kpis")) ? (
              <DashboardAccessPlaceholder type="permission" message="You do not have permission to view shipments statistics and charts." />
            ) : null}
          </div>

          {/* Shipments and Revenue by Country */}
          <div className="relative overflow-hidden rounded-xl flex flex-col">
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.4 }}
              className="bg-white dark:bg-slate-800 p-4 sm:p-6 rounded-xl sm:rounded-2xl shadow-lg border border-gray-200 dark:border-gray-700 flex flex-col h-full"
            >
              <div className="flex items-center justify-between mb-4 sm:mb-6">
                <h3 className="text-base sm:text-lg font-semibold text-gray-800 dark:text-white">
                  Shipments and Revenue by Country
                </h3>
                <DollarSign className="w-4 h-4 sm:w-5 sm:h-5 text-green-500" />
              </div>
              {data.revenueByDestination && data.revenueByDestination.length > 0 && data.revenueByDestination[0].destination !== "No Data" && (data.revenueByDestination.some(d => d.revenue > 0) || data.revenueByDestination.some(d => d.shipments > 0)) ? (
                <div className="space-y-3">
                  <CountryRevenueMap
                    data={data.revenueByDestination
                      .filter(d => d.destination && d.destination !== "No Data")}
                    onHoverCountry={setSelectedCountryIso}
                    onClickCountry={(info) => setSelectedCountryIso(info?.iso || null)}
                    onFullscreen={() => setMapFullscreen(true)}
                  />
                </div>
              ) : (
                <div className="h-[250px] flex items-center justify-center text-gray-500 dark:text-gray-400">
                  <div className="text-center">
                    <DollarSign className="w-12 h-12 mx-auto mb-2 text-gray-300" />
                    <p>No data available</p>
                    <p className="text-sm">Check if you have shipments and invoices in your database</p>
                  </div>
                </div>
              )}
            </motion.div>
            {!hasFeature("map") ? (
              <DashboardAccessPlaceholder type="upgrade" message="Upgrade to unlock real-time shipments geo-mapping tracking." />
            ) : !hasPermission("view_map") ? (
              <DashboardAccessPlaceholder type="permission" message="You do not have permission to view shipments interactive tracking maps." />
            ) : null}
          </div>
        </div>
{/* Fullscreen Map Modal */}
        {mapFullscreen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 sm:p-8">
            <div className="relative w-full max-w-5xl bg-white dark:bg-slate-800 rounded-2xl shadow-2xl border border-gray-200 dark:border-gray-700 p-4 sm:p-6">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-lg font-semibold text-gray-800 dark:text-white">
                  Shipments and Revenue by Country
                </h3>
                <button
                  onClick={() => setMapFullscreen(false)}
                  className="p-2 rounded-lg hover:bg-gray-100 dark:hover:bg-slate-700 transition-colors"
                >
                  <X className="w-5 h-5 text-gray-500 dark:text-gray-400" />
                </button>
              </div>
              <CountryRevenueMap
                data={data.revenueByDestination
                  .filter(d => d.destination && d.destination !== "No Data")}
                onHoverCountry={setSelectedCountryIso}
                onClickCountry={(info) => setSelectedCountryIso(info?.iso || null)}
              />
            </div>
          </div>
        )}

        {/* Top Customers Chart */}
        <div className="mb-6 md:mb-8 relative overflow-hidden rounded-xl">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.6 }}
            className="bg-white dark:bg-slate-800 p-4 sm:p-6 rounded-xl sm:rounded-2xl shadow-lg border border-gray-200 dark:border-gray-700"
          >
            <div className="flex items-center justify-between mb-4 sm:mb-6">
              <h3 className="text-base sm:text-lg font-semibold text-gray-800 dark:text-white">
                Top Customers
              </h3>
              <TrendingUp className="w-4 h-4 sm:w-5 sm:h-5 text-green-500" />
            </div>
            <ResponsiveContainer width="100%" height={400} className="sm:h-[450px]">
              <BarChart data={data.topCustomers.slice(0, 25)} margin={{ top: 5, right: 30, left: 0, bottom: 70 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#374151" opacity={0.1} />
                <XAxis 
                  dataKey="customer" 
                  stroke="#6B7280" 
                  angle={-45} 
                  textAnchor="end" 
                  height={80} 
                  fontSize={10}
                  interval={0}
                />
                <YAxis yAxisId="left" stroke="#6B7280" fontSize={12} />
                <YAxis yAxisId="right" orientation="right" stroke="#6B7280" fontSize={12} />
                <Tooltip 
                  contentStyle={{ 
                    backgroundColor: '#1F2937', 
                    border: 'none', 
                    borderRadius: '8px',
                    color: '#F9FAFB',
                    fontSize: '12px'
                  }}
                  formatter={(value: any, name: any) => [
                    name === 'shipments' ? value : value.toLocaleString(),
                    name === 'shipments' ? 'Shipments' : name === 'totalSpent' ? 'Total Spent' : 'Avg Order Value'
                  ]}
                  labelFormatter={(label: any) => label}
                  content={({ active, payload, label }: any) => {
                    if (active && payload && payload.length) {
                      const customer = data.topCustomers.find(c => c.customer === label);
                      const formattedDate = customer?.lastShipmentDate 
                        ? new Date(customer.lastShipmentDate).toLocaleDateString('en-GB', { 
                            year: '2-digit', 
                            month: '2-digit', 
                            day: '2-digit' 
                          }).split('/').join('/')
                        : null;
                      
                      return (
                        <div style={{
                          backgroundColor: '#1F2937',
                          border: 'none',
                          borderRadius: '8px',
                          padding: '12px',
                          color: '#F9FAFB',
                          fontSize: '12px'
                        }}>
                          <div style={{ marginBottom: '8px', fontWeight: 'bold' }}>
                            {label}
                          </div>
                          {payload.map((entry: any, index: number) => (
                            <div key={index} style={{ color: entry.color, margin: '4px 0' }}>
                              {entry.name === 'shipments' ? 'Shipments' : entry.name === 'totalSpent' ? 'Total Spent' : 'Avg Order Value'}: {entry.name === 'shipments' ? entry.value : entry.value.toLocaleString()}
                            </div>
                          ))}
                          {formattedDate && (
                            <div style={{ marginTop: '8px', borderTop: '1px solid #374151', paddingTop: '8px', fontSize: '10px', color: '#9CA3AF' }}>
                              Last Shipment: {formattedDate}
                            </div>
                          )}
                        </div>
                      );
                    }
                    return null;
                  }}
                />
                <Bar yAxisId="left" dataKey="shipments" fill="#10B981" radius={[4, 4, 0, 0]} name="shipments" />
                <Line yAxisId="right" type="monotone" dataKey="totalSpent" stroke="#F59E0B" strokeWidth={3} name="totalSpent" />
                <Line yAxisId="right" type="monotone" dataKey="avgOrderValue" stroke="#EF4444" strokeWidth={2} name="avgOrderValue" />
              </BarChart>
            </ResponsiveContainer>
            <div className="mt-3 sm:mt-4 text-xs sm:text-sm text-gray-600 dark:text-gray-400 text-center font-medium">
              Shipments (bars), Total Spent (orange line), Avg Order Value (red line)
            </div>
          </motion.div>
          {!hasFeature("customersPage") || !hasFeature("analytics") ? (
            <DashboardAccessPlaceholder type="upgrade" message="Upgrade to unlock customer directories and analytics performance tracking." />
          ) : !hasPermission("view_analytics") || !hasPermission("view_customers") ? (
            <DashboardAccessPlaceholder type="permission" message="You do not have permission to view top customers chart stats." />
          ) : null}
        </div>
{/* Recent Activity Table - Tabbed Interface */}
        <div className="relative overflow-hidden rounded-xl">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.8 }}
            className="bg-white dark:bg-slate-800 p-4 sm:p-6 rounded-xl sm:rounded-2xl shadow-lg border border-gray-200 dark:border-gray-700"
          >
            <div className="flex items-center justify-between mb-4 sm:mb-6">
              <div className="flex items-center gap-2">
                {/* Tab Navigation */}
                <div className="flex bg-gray-100 dark:bg-gray-700 rounded-lg p-1">
                  <button
                    onClick={() => setActiveTab('shipments')}
                    className={`px-3 py-2 text-sm font-medium rounded-md transition-all duration-200 flex items-center gap-2 ${
                      activeTab === 'shipments'
                        ? 'bg-white dark:bg-gray-600 text-indigo-600 dark:text-indigo-400 shadow-sm'
                        : 'text-gray-600 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200'
                    }`}
                  >
                    <Package className="w-4 h-4" />
                    Recent Shipments
                  </button>
                  <button
                    onClick={() => setActiveTab('payments')}
                    className={`px-3 py-2 text-sm font-medium rounded-md transition-all duration-200 flex items-center gap-2 ${
                      activeTab === 'payments'
                        ? 'bg-white dark:bg-gray-600 text-indigo-600 dark:text-indigo-400 shadow-sm'
                        : 'text-gray-600 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200'
                    }`}
                  >
                    <DollarSign className="w-4 h-4" />
                    Recent Payments
                  </button>
                </div>
              </div>
              <button
                onClick={() => {
                  if (activeTab === 'shipments') {
                    router.push('/dashboard/shipments?status=All');
                  } else {
                    router.push('/dashboard/accounts/payments?type=All');
                  }
                }}
                className="px-4 py-2 text-sm font-medium text-indigo-600 dark:text-indigo-400 hover:text-indigo-700 dark:hover:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-900/20 rounded-md transition-all duration-200 flex items-center gap-2"
              >
                View All
                <ArrowUpRight className="w-4 h-4" />
              </button>
            </div>

            {/* Tab Content */}
            <div className="overflow-x-auto">
              {activeTab === 'shipments' ? (
                /* Shipments Table (aligned with All Shipments table) */
                <div className="rounded-2xl border border-blue-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-xs overflow-hidden">
                  <div className="overflow-x-auto">
                    {data.recentShipments.length === 0 ? (
                      <p className="text-slate-400 text-center py-10 text-sm">
                        No recent shipments found.
                      </p>
                    ) : (
                      <table className="w-full text-xs text-left">
                        <thead className="bg-slate-50 dark:bg-zinc-950 border-b border-blue-100 dark:border-zinc-800 text-slate-600 dark:text-slate-300">
                          <tr>
                            <th className="py-2.5 px-3 text-left font-bold whitespace-nowrap">Booking &amp; Date</th>
                            <th className="px-2 sm:px-3 lg:px-4 py-2 text-left min-w-[180px] font-bold">
                              <span className="hidden sm:inline">Sender / Recipient</span>
                              <span className="sm:hidden">S / R</span>
                            </th>
                            <th className="py-2.5 px-3 text-left font-bold whitespace-nowrap">Route</th>
                            <th className="py-2.5 px-3 text-left font-bold whitespace-nowrap">Mode &amp; Term</th>
                            <th className="px-2 sm:px-3 lg:px-4 py-2 text-left font-bold whitespace-nowrap">
                              <span className="hidden sm:inline">Weight / CBM</span>
                              <span className="sm:hidden">W / Pcs</span>
                            </th>
                            <th className="px-2 sm:px-3 lg:px-4 py-2 text-left min-w-[140px] font-bold">
                              <span className="hidden sm:inline">Tracking</span>
                              <span className="sm:hidden">T</span>
                            </th>
                            <th className="px-2 sm:px-3 lg:px-4 py-2 text-left font-bold">Total</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-blue-100/70 dark:divide-zinc-800 text-xs text-slate-700 dark:text-slate-200">
                          {data.recentShipments.map((shipment) => {
                            const dateSrc = shipment.shipmentDate || shipment.createdAt;
                            const parsedDate =
                              typeof dateSrc === "string" ? parseISO(dateSrc) : new Date(dateSrc);
                            const dateLabel = isNaN(parsedDate.getTime())
                              ? "—"
                              : format(parsedDate, "dd/MM/yyyy");
                            const timeLabel = isNaN(parsedDate.getTime())
                              ? ""
                              : format(parsedDate, "HH:mm");

                            const origLabel = [shipment.originCity, shipment.originCountry]
                              .filter(Boolean)
                              .join(", ");
                            const destCountryName =
                              shipment.destinationCountry || shipment.destination || "N/A";
                            const destLabel = [shipment.destinationCity, destCountryName]
                              .filter(Boolean)
                              .join(", ");

                            let incoterm = "";
                            try {
                              const raw = shipment.calculatedValues;
                              const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
                              incoterm = (parsed as { incoterm?: string } | null)?.incoterm || "";
                            } catch {
                              incoterm = "";
                            }
                            const termParts = [incoterm, shipment.packaging].filter(Boolean);
                            const term =
                              termParts.length > 0
                                ? termParts.join(" · ")
                                : shipment.serviceMode || shipment.deliveryTime || "—";

                            const l = Number(shipment.length || 0);
                            const w = Number(shipment.width || 0);
                            const h = Number(shipment.height || 0);
                            const pcs = Number(shipment.amount || 1);
                            const cbmStr =
                              l > 0 && w > 0 && h > 0
                                ? ((l * w * h * pcs) / 1000000).toFixed(2)
                                : "0.00";

                            const displayTrackingId =
                              shipment.trackingId?.replace(/^#/, "") || "";

                            return (
                              <motion.tr
                                key={shipment.id}
                                className="hover:bg-[#F5F9FF]/70 dark:hover:bg-zinc-800/40 transition-colors"
                              >
                                <td className="py-2.5 px-3 whitespace-nowrap">
                                  <button
                                    onClick={() => router.push(`/dashboard/shipments/${shipment.id}`)}
                                    className="font-bold text-[#0057FF] dark:text-sky-400 hover:underline cursor-pointer"
                                  >
                                    {shipment.invoiceNumber}
                                  </button>
                                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                                    {dateLabel}
                                    {timeLabel ? ` · ${timeLabel}` : ""}
                                  </div>
                                </td>
                                <td className="px-2 sm:px-3 lg:px-4 py-2 sm:py-3">
                                  <div className="flex items-center gap-3">
                                    <div className="w-8 h-8 rounded-full bg-blue-50 dark:bg-blue-950/40 border border-blue-100 dark:border-blue-900/60 flex items-center justify-center text-xs font-bold text-blue-600 dark:text-blue-300 shrink-0">
                                      {getInitials(shipment.senderName)}
                                    </div>
                                    <div className="min-w-0 flex-1">
                                      <div className="font-semibold text-gray-900 dark:text-gray-100 truncate">
                                        <span className="hidden sm:inline">{shipment.senderName || "N/A"}</span>
                                        <span className="sm:hidden">{truncateName(shipment.senderName, 14)}</span>
                                      </div>
                                      <div className="mt-0.5 flex items-center gap-1 text-xs text-gray-500 dark:text-gray-400 min-w-0">
                                        <ArrowRight className="h-3 w-3 shrink-0 text-slate-400 animate-pulse" />
                                        <span className="truncate">
                                          <span className="hidden sm:inline">{shipment.recipientName || "N/A"}</span>
                                          <span className="sm:hidden">{truncateName(shipment.recipientName, 14)}</span>
                                        </span>
                                      </div>
                                    </div>
                                  </div>
                                </td>
                                <td className="py-2.5 px-3 whitespace-nowrap">
                                  {origLabel ? (
                                    <>
                                      <div className="font-semibold text-[#0B1F3A] dark:text-slate-100">
                                        {origLabel}
                                      </div>
                                      <div className="mt-0.5 flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
                                        <ArrowRight className="h-3 w-3 shrink-0 text-slate-400" />
                                        <span>{destLabel}</span>
                                      </div>
                                    </>
                                  ) : (
                                    <div className="font-semibold text-[#0B1F3A] dark:text-slate-100">
                                      {destLabel}
                                    </div>
                                  )}
                                </td>
                                <td className="py-2.5 px-3 whitespace-nowrap">
                                  <div className="font-semibold text-[#0B1F3A] dark:text-slate-100">
                                    {shipment.shippingMode || shipment.serviceMode || "N/A"}
                                  </div>
                                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                    {term}
                                  </div>
                                </td>
                                <td className="px-2 sm:px-3 lg:px-4 py-2 sm:py-3 whitespace-nowrap">
                                  <div className="font-semibold text-slate-900 dark:text-white tabular-nums">
                                    {shipment.totalWeight || 0} kg · {pcs} pcs
                                  </div>
                                  <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                                    {cbmStr} CBM
                                  </div>
                                </td>
                                <td className="px-2 sm:px-3 lg:px-4 py-2 sm:py-3">
                                  <div className="flex min-w-0 flex-col items-start gap-1">
                                    {getTrackingUrl(shipment) ? (
                                      <a
                                        href={getTrackingUrl(shipment)!}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="block max-w-full truncate font-bold text-slate-900 dark:text-white hover:text-white dark:hover:text-black hover:bg-slate-900 dark:hover:bg-white px-2 py-1 rounded transition-colors duration-200 cursor-pointer"
                                      >
                                        <span className="hidden sm:inline">{displayTrackingId}</span>
                                        <span className="sm:hidden">{displayTrackingId.substring(0, 8)}...</span>
                                      </a>
                                    ) : (
                                      <button
                                        onClick={() => router.push(`/dashboard/shipments/${shipment.id}`)}
                                        className="block max-w-full truncate text-left font-bold text-slate-900 dark:text-white hover:text-white dark:hover:text-black hover:bg-slate-900 dark:hover:bg-white px-2 py-1 rounded transition-colors duration-200 cursor-pointer"
                                      >
                                        <span className="hidden sm:inline">{displayTrackingId}</span>
                                        <span className="sm:hidden">{displayTrackingId.substring(0, 8)}...</span>
                                      </button>
                                    )}
                                    {shipment.status && (
                                      <span
                                        className={`rounded px-1.5 sm:px-2 py-0.5 text-xs font-medium ${getDeliveryStatusColor(
                                          shipment.status
                                        )}`}
                                      >
                                        {shipment.status}
                                      </span>
                                    )}
                                  </div>
                                </td>
                                <td className="px-2 sm:px-3 lg:px-4 py-2 sm:py-3">
                                  <div className="min-w-0">
                                    <div className="font-semibold text-gray-900 dark:text-gray-100">
                                      {Number(shipment.totalCost || 0).toLocaleString()}
                                    </div>
                                    {shipment.invoiceStatus && (
                                      <span
                                        className={`mt-1 inline-block rounded px-1.5 sm:px-2 py-0.5 text-xs font-medium ${getInvoiceColor(
                                          shipment.invoiceStatus
                                        )}`}
                                      >
                                        <span className="hidden sm:inline">{shipment.invoiceStatus}</span>
                                        <span className="sm:hidden">{shipment.invoiceStatus.substring(0, 3)}</span>
                                      </span>
                                    )}
                                  </div>
                                </td>
                              </motion.tr>
                            );
                          })}
                        </tbody>
                      </table>
                    )}
                  </div>
                </div>
              ) : (
                /* Payments Table */
                <table className="min-w-full table-auto border-separate border-spacing-y-2 sm:border-spacing-y-4">
                  <thead>
                    <tr className="text-xs sm:text-sm text-gray-500 dark:text-gray-300 font-medium">
                      <th className="px-2 sm:px-3 lg:px-4 py-2 text-left">Date</th>
                      <th className="px-2 sm:px-3 lg:px-4 py-2 text-left">Party</th>
                      <th className="px-2 sm:px-3 lg:px-4 py-2 text-left">Category</th>
                      <th className="px-2 sm:px-3 lg:px-4 py-2 text-left">Description</th>
                      <th className="px-2 sm:px-3 lg:px-4 py-2 text-left">Reference</th>
                      <th className="px-2 sm:px-3 lg:px-4 py-2 text-left">Invoice</th>
                      <th className="px-2 sm:px-3 lg:px-4 py-2 text-left">Amount</th>
                      <th className="px-2 sm:px-3 lg:px-4 py-2 text-left">Mode</th>
                    </tr>
                  </thead>
                  <tbody className="text-xs sm:text-sm text-gray-700 dark:text-gray-200 font-light">
                    {data.recentPayments.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="text-center py-6 text-sm text-gray-500">
                          No recent payments found
                        </td>
                      </tr>
                    ) : (
                      data.recentPayments.map((payment) => (
                        <motion.tr
                          key={payment.id}
                          className="bg-gray-50 dark:bg-slate-900/40 hover:bg-slate-100 dark:hover:bg-slate-900 transition-all rounded-lg"
                        >
                          <td className="px-2 sm:px-3 lg:px-4 py-2 sm:py-3 whitespace-nowrap">
                            {new Date(payment.createdAt).toLocaleDateString('en-GB', {
                              year: '2-digit',
                              month: '2-digit',
                              day: '2-digit',
                            }).split('/').join('/')}
                          </td>
                          <td className="px-2 sm:px-3 lg:px-4 py-2 sm:py-3 whitespace-nowrap font-medium text-slate-700 dark:text-slate-300">
                            <div>
                              <div className="font-semibold text-slate-800 dark:text-slate-100">{payment.partyName}</div>
                              <div className="text-[10px] text-gray-550 dark:text-gray-400">{payment.partyType}</div>
                            </div>
                          </td>
                          <td className="px-2 sm:px-3 lg:px-4 py-2 sm:py-3 whitespace-nowrap">
                            {payment.category || 'N/A'}
                          </td>
                          <td className="px-2 sm:px-3 lg:px-4 py-2 sm:py-3 max-w-[200px] truncate text-slate-650 dark:text-gray-400">
                            {payment.description}
                          </td>
                          <td className="px-2 sm:px-3 lg:px-4 py-2 sm:py-3 whitespace-nowrap font-mono text-[10px] sm:text-xs">
                            {payment.reference}
                          </td>
                          <td className="px-2 sm:px-3 lg:px-4 py-2 sm:py-3 whitespace-nowrap font-medium text-slate-700 dark:text-slate-300">
                            {payment.invoice}
                          </td>
                          <td className="px-2 sm:px-3 lg:px-4 py-2 sm:py-3 font-bold">
                            <span className={payment.type === 'INCOME' ? 'text-green-600 font-bold' : 'text-red-550 font-bold'}>
                              {data.currency} {payment.amount.toLocaleString()}
                            </span>
                          </td>
                          <td className="px-2 sm:px-3 lg:px-4 py-2 sm:py-3 text-gray-650 dark:text-gray-400 whitespace-nowrap font-medium">
                            {payment.paymentMode || 'N/A'}
                          </td>
                        </motion.tr>
                      ))
                    )}
                  </tbody>
                </table>
              )}
            </div>
          </motion.div>
          {!hasFeature("activityLogs") ? (
            <DashboardAccessPlaceholder type="upgrade" message="Upgrade to unlock audit trail and recent activity logging." />
          ) : !hasPermission("view_activity") ? (
            <DashboardAccessPlaceholder type="permission" message="You do not have permission to view recent activity tracking logs." />
          ) : null}
        </div>
      </div>
{/* Accounts Receivable Modal */}
      {showReceivableModal && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50"
          onClick={() => setShowReceivableModal(false)}
        >
          <motion.div
            initial={{ scale: 0.9, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.9, opacity: 0 }}
            className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl max-w-4xl w-full max-h-[90vh] overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between p-6 border-b border-gray-200 dark:border-gray-700">
              <div>
                <h2 className="text-2xl font-bold text-gray-800 dark:text-white">
                  Accounts Receivable Details
                </h2>
                <p className="text-gray-600 dark:text-gray-400 mt-1">
                  Customers who owe you money
                </p>
              </div>
              <button
                onClick={() => setShowReceivableModal(false)}
                className="p-2 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg transition-colors"
              >
                <svg className="w-6 h-6 text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            {/* Modal Content */}
            <div className="p-6 overflow-y-auto max-h-[calc(90vh-120px)]">
              {/* Summary Cards */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
                <div className="bg-green-50 dark:bg-green-900/20 p-4 rounded-xl border border-green-200 dark:border-green-800">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm text-green-600 dark:text-green-400">Total Receivable</p>
                      <p className="text-2xl font-bold text-green-800 dark:text-green-200">
                        {data.accountsData.accountsReceivable.toLocaleString()}
                      </p>
                    </div>
                    <DollarSign className="w-8 h-8 text-green-600" />
                  </div>
                </div>
                <div className="bg-blue-50 dark:bg-blue-900/20 p-4 rounded-xl border border-blue-200 dark:border-blue-800">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm text-blue-600 dark:text-blue-400">Customers with Balances</p>
                      <p className="text-2xl font-bold text-blue-800 dark:text-blue-200">
                        {(data.accountsData.receivableCustomers || []).length}
                      </p>
                    </div>
                    <Users className="w-8 h-8 text-blue-600" />
                  </div>
                </div>
                <div className="bg-orange-50 dark:bg-orange-900/20 p-4 rounded-xl border border-orange-200 dark:border-orange-800">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm text-orange-600 dark:text-orange-400">Largest Balance</p>
                      <p className="text-2xl font-bold text-orange-800 dark:text-orange-200">
                        {(data.accountsData.receivableCustomers || []).length > 0 
                          ? Math.abs(Math.min(...(data.accountsData.receivableCustomers || []).map(c => c.currentBalance))).toLocaleString()
                          : '0'
                        }
                      </p>
                    </div>
                    <TrendingUp className="w-8 h-8 text-orange-600" />
                  </div>
                </div>
              </div>

              {/* Customer Receivables Table */}
              <div className="bg-white dark:bg-slate-700 rounded-xl border border-gray-200 dark:border-gray-600 overflow-hidden">
                <div className="px-6 py-4 border-b border-gray-200 dark:border-gray-600">
                  <h3 className="text-lg font-semibold text-gray-800 dark:text-white">
                    Customer Outstanding Balances
                  </h3>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full">
                    <thead className="bg-gray-50 dark:bg-slate-600">
                      <tr>
                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 tracking-wider">
                          Customer
                        </th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 tracking-wider">
                          Total spent
                        </th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 tracking-wider">
                          Shipments
                        </th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 tracking-wider">
                          Avg order value
                        </th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 tracking-wider">
                          Outstanding
                        </th>
                      </tr>
                    </thead>
                    <tbody className="bg-white dark:bg-slate-700 divide-y divide-gray-200 dark:divide-gray-600">
                      {(data.accountsData.receivableCustomers || []).map((customer, index) => (
                        <tr key={index} className="hover:bg-gray-50 dark:hover:bg-slate-600 transition-colors">
                          <td className="px-6 py-4 whitespace-nowrap">
                            <div className="text-sm font-medium text-gray-900 dark:text-white">
                              {customer.customer}
                            </div>
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap">
                            <div className="text-sm text-gray-900 dark:text-white font-medium">
                              {customer.totalSpent.toLocaleString()}
                            </div>
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap">
                            <div className="text-sm text-gray-500 dark:text-gray-400">
                              {customer.shipments}
                            </div>
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap">
                            <div className="text-sm text-gray-500 dark:text-gray-400">
                              {customer.avgOrderValue.toLocaleString()}
                            </div>
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap">
                            <div className="text-sm font-medium text-red-600 dark:text-red-400">
                              {Math.abs(customer.currentBalance).toLocaleString()}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

            </div>
          </motion.div>
        </motion.div>
      )}

      {/* Customers Modal */}
      {showCustomersModal && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50"
          onClick={() => setShowCustomersModal(false)}
        >
          <motion.div
            initial={{ scale: 0.9, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.9, opacity: 0 }}
            className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl max-w-4xl w-full max-h-[90vh] overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between p-6 border-b border-gray-200 dark:border-gray-700">
              <div>
                <h2 className="text-2xl font-bold text-gray-800 dark:text-white">
                  Customer Overview
                </h2>
                <p className="text-gray-600 dark:text-gray-400 mt-1">
                  Active and inactive customer breakdown
                </p>
              </div>
              <div className="flex items-center gap-3">
                <button
                  onClick={() => window.location.href = '/dashboard/customers/inactive'}
                  className="bg-orange-500 hover:bg-orange-600 text-white px-4 py-2 rounded-lg transition-colors flex items-center gap-2"
                >
                  <Users className="w-4 h-4" />
                  Check Inactive
                </button>
                <button
                  onClick={() => setShowCustomersModal(false)}
                  className="p-2 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg transition-colors"
                >
                  <svg className="w-6 h-6 text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>
            </div>

            {/* Modal Content */}
            <div className="p-6 overflow-y-auto max-h-[calc(90vh-120px)]">
              {/* Summary Cards */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
                <div className="bg-purple-50 dark:bg-purple-900/20 p-4 rounded-xl border border-purple-200 dark:border-purple-800">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm text-purple-600 dark:text-purple-400">Total Customers</p>
                      <p className="text-2xl font-bold text-purple-800 dark:text-purple-200">
                        {data.totalCustomers.toLocaleString()}
                      </p>
                    </div>
                    <Users className="w-8 h-8 text-purple-600" />
                  </div>
                </div>
                <div className="bg-green-50 dark:bg-green-900/20 p-4 rounded-xl border border-green-200 dark:border-green-800">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm text-green-600 dark:text-green-400">Active Customers</p>
                      <p className="text-2xl font-bold text-green-800 dark:text-green-200">
                        {data.activeCustomers.toLocaleString()}
                      </p>
                    </div>
                    <Activity className="w-8 h-8 text-green-600" />
                  </div>
                </div>
                <div className="bg-red-50 dark:bg-red-900/20 p-4 rounded-xl border border-red-200 dark:border-red-800">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm text-red-600 dark:text-red-400">Inactive Customers</p>
                      <p className="text-2xl font-bold text-red-800 dark:text-red-200">
                        {data.inactiveCustomers.toLocaleString()}
                      </p>
                    </div>
                    <Users className="w-8 h-8 text-red-600" />
                  </div>
                </div>
              </div>

              {/* Customer Statistics */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="bg-white dark:bg-slate-700 rounded-xl border border-gray-200 dark:border-gray-600 p-6">
                  <h4 className="text-lg font-semibold text-gray-800 dark:text-white mb-4">
                    Customer Activity Rate
                  </h4>
                  <div className="space-y-3">
                    <div className="flex justify-between items-center">
                      <span className="text-sm text-gray-600 dark:text-gray-400">Active Rate</span>
                      <span className="text-lg font-bold text-green-600">
                        {data.totalCustomers > 0 ? ((data.activeCustomers / data.totalCustomers) * 100).toFixed(1) : 0}%
                      </span>
                    </div>
                    <div className="w-full bg-gray-200 dark:bg-gray-600 rounded-full h-2">
                      <div 
                        className="bg-green-500 h-2 rounded-full transition-all duration-300"
                        style={{ width: `${data.totalCustomers > 0 ? (data.activeCustomers / data.totalCustomers) * 100 : 0}%` }}
                      ></div>
                    </div>
                  </div>
                </div>

                <div className="bg-white dark:bg-slate-700 rounded-xl border border-gray-200 dark:border-gray-600 p-6">
                  <h4 className="text-lg font-semibold text-gray-800 dark:text-white mb-4">
                    Customer Status Summary
                  </h4>
                  <div className="space-y-3">
                    <div className="flex justify-between items-center">
                      <div className="flex items-center gap-2">
                        <div className="w-3 h-3 bg-green-500 rounded-full"></div>
                        <span className="text-sm text-gray-600 dark:text-gray-400">Active</span>
                      </div>
                      <span className="text-lg font-bold text-gray-800 dark:text-white">
                        {data.activeCustomers}
                      </span>
                    </div>
                    <div className="flex justify-between items-center">
                      <div className="flex items-center gap-2">
                        <div className="w-3 h-3 bg-red-500 rounded-full"></div>
                        <span className="text-sm text-gray-600 dark:text-gray-400">Inactive</span>
                      </div>
                      <span className="text-lg font-bold text-gray-800 dark:text-white">
                        {data.inactiveCustomers}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Notes */}
              <div className="mt-6 p-4 bg-blue-50 dark:bg-blue-900/20 rounded-xl border border-blue-200 dark:border-blue-800">
                <div className="flex items-start">
                  <div className="shrink-0">
                    <svg className="w-5 h-5 text-blue-400" fill="currentColor" viewBox="0 0 20 20">
                      <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 000 2v3a1 1 0 001 1h1a1 1 0 100-2v-3a1 1 0 00-1-1H9z" clipRule="evenodd" />
                    </svg>
                  </div>
                  <div className="ml-3">
                    <h3 className="text-sm font-medium text-blue-800 dark:text-blue-200">
                      Customer Status Information
                    </h3>
                    <div className="mt-2 text-sm text-blue-700 dark:text-blue-300">
                      <p>
                        Active customers are those with "Active" status in the system. Inactive customers 
                        have been marked as "Inactive" and may require attention or reactivation.
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </div>
  );
};

const MetricCard = ({ title, value, change, icon, bgColor, iconColor, onClick, currentMonth, footerLabel = "This month" }: {
  title: string | React.ReactNode;
  value: string | number;
  change: number;
  icon: React.ReactNode;
  bgColor: string;
  iconColor: string;
  onClick?: () => void;
  currentMonth?: string | number;
  /** Shown next to the pill; values are current-period totals from the API, not “since last month” deltas */
  footerLabel?: string;
}) => {
  // Helper function to get light background color based on bgColor
  const getLightBgColor = () => {
    if (bgColor.includes('green')) return 'bg-green-100 dark:bg-green-900/20';
    if (bgColor.includes('orange') || bgColor.includes('red')) return 'bg-red-100 dark:bg-red-900/20';
    if (bgColor.includes('blue')) return 'bg-blue-100 dark:bg-blue-900/20';
    if (bgColor.includes('purple')) return 'bg-purple-100 dark:bg-purple-900/20';
    return 'bg-gray-100 dark:bg-gray-900/20';
  };

  // Helper function to get text color based on bgColor
  const getTextColor = () => {
    if (bgColor.includes('green')) return 'text-green-700 dark:text-green-300';
    if (bgColor.includes('orange') || bgColor.includes('red')) return 'text-red-700 dark:text-red-300';
    if (bgColor.includes('blue')) return 'text-blue-700 dark:text-blue-300';
    if (bgColor.includes('purple')) return 'text-purple-700 dark:text-purple-300';
    return 'text-gray-700 dark:text-gray-300';
  };

  const valStr = String(value);
  const fontSizeClass = valStr.length > 13
    ? "text-sm sm:text-base lg:text-lg font-bold"
    : valStr.length > 10
    ? "text-base sm:text-lg lg:text-xl font-bold"
    : "text-lg sm:text-xl lg:text-2xl font-bold";

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.3 }}
      className={`relative bg-white dark:bg-slate-800 p-4 sm:p-6 rounded-xl sm:rounded-2xl shadow-lg border border-gray-200 dark:border-gray-700 hover:shadow-xl transition-all duration-300 h-full flex flex-col justify-between ${onClick ? 'cursor-pointer hover:scale-105' : ''}`}
      onClick={onClick}
    >
      <div className="flex items-center mb-3 sm:mb-4 relative">
        <div className="flex items-center gap-3 sm:gap-4 flex-1 min-w-0">
          <div className={`${bgColor} ${iconColor} p-2 sm:p-3 rounded-lg sm:rounded-xl shrink-0`}>{icon}</div>
          <div className="flex-1 min-w-0">
            <p className="text-xs sm:text-sm text-gray-600 dark:text-gray-400 mb-1 pr-16 sm:pr-20 truncate">{title}</p>
            <h3 className={`${fontSizeClass} text-gray-900 dark:text-white whitespace-nowrap truncate`} title={valStr}>
              {value}
            </h3>
          </div>
        </div>
        <div className="absolute top-0 right-0">
          <div className={`flex items-center text-xs sm:text-sm font-medium ${
            change >= 0 ? 'text-green-600' : 'text-red-600'
          }`}>
            {change >= 0 ? <ArrowUpRight className="w-3 h-3 sm:w-4 sm:h-4 mr-1" /> : <ArrowDownRight className="w-3 h-3 sm:w-4 sm:h-4 mr-1" />}
            {Math.abs(change)}%
          </div>
        </div>
      </div>
      <div>
        {currentMonth !== undefined && (
          <div className="mt-3 flex items-center justify-end gap-2">
            <span className="text-sm text-gray-600 dark:text-gray-400 text-right max-w-[55%] sm:max-w-none">{footerLabel}</span>
            <div className={`px-3 py-1.5 rounded-full ${getLightBgColor()} ${getTextColor()}`}>
              <span className="text-sm font-semibold">
                {typeof currentMonth === 'number' ? currentMonth.toLocaleString() : currentMonth}
              </span>
            </div>
          </div>
        )}
      </div>
    </motion.div>
  );
};

const PerformanceCard = ({ title, value, icon, color, bgColor }: {
  title: string;
  value: string | number;
  icon: React.ReactNode;
  color: string;
  bgColor: string;
}) => (
  <motion.div
    initial={{ opacity: 0, y: 20 }}
    animate={{ opacity: 1, y: 0 }}
    transition={{ duration: 0.3 }}
    className={`${bgColor} p-4 sm:p-6 rounded-xl sm:rounded-2xl border border-transparent hover:shadow-lg transition-all duration-300`}
  >
    <div className="flex items-center gap-2 sm:gap-3">
      <div className={`${color} p-2 rounded-lg bg-white dark:bg-slate-700`}>{icon}</div>
      <div>
        <p className="text-xs sm:text-sm text-gray-600 dark:text-gray-400 mb-1">{title}</p>
        <h3 className={`text-base sm:text-lg lg:text-xl font-bold ${color}`}>{value}</h3>
      </div>
    </div>
  </motion.div>
);

const StatusBadge = ({ status }: { status: string }) => {
  const getStatusStyle = (status: string) => {
    switch (status) {
      case "Delivered":
        return "bg-green-100 dark:bg-green-900/30 text-green-800 dark:text-green-400 border-green-200 dark:border-green-800";
      case "Out for Delivery":
        return "bg-indigo-100 dark:bg-indigo-900/30 text-indigo-800 dark:text-indigo-400 border-indigo-200 dark:border-indigo-800";
      case "Arrived at Destination":
        return "bg-teal-100 dark:bg-teal-900/30 text-teal-800 dark:text-teal-400 border-teal-200 dark:border-teal-800";
      case "In Transit":
        return "bg-blue-100 dark:bg-blue-900/30 text-blue-800 dark:text-blue-400 border-blue-200 dark:border-blue-800";
      case "Pending":
        return "bg-yellow-100 dark:bg-yellow-900/30 text-yellow-800 dark:text-yellow-400 border-yellow-200 dark:border-yellow-800";
      default:
        return "bg-gray-100 dark:bg-gray-900/30 text-gray-800 dark:text-gray-400 border-gray-200 dark:border-gray-800";
    }
  };

  return (
    <span className={`px-3 py-1 rounded-full text-xs font-medium border ${getStatusStyle(status)}`}>
      {status}
    </span>
  );
};

const getInvoiceColor = (status: string) => {
  switch (status?.toLowerCase()) {
    case "unpaid":
      return "bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-400";
    case "paid":
      return "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400";
    case "partial":
      return "bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-400";
    case "overdue":
      return "bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-400";
    case "cancelled":
      return "bg-gray-100 text-gray-800 dark:bg-gray-900/30 dark:text-gray-400";
    default:
      return "bg-gray-100 text-gray-800 dark:bg-gray-900/30 dark:text-gray-400";
  }
};

const getDeliveryStatusColor = (status: string) => {
  switch (status?.toLowerCase()) {
    case "delivered":
      return "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400";
    case "in_transit":
    case "in transit":
      return "bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-400";
    case "processing":
      return "bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-400";
    case "in_warehouse":
    case "in warehouse":
      return "bg-purple-100 text-purple-800 dark:bg-purple-900/30 dark:text-purple-400";
    case "cancelled":
      return "bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-400";
    default:
      return "bg-gray-100 text-gray-800 dark:bg-gray-900/30 dark:text-gray-400";
  }
};

export default DashboardPage;
