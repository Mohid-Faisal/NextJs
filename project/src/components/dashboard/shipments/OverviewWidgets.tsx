"use client";

import { useMemo, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Activity, ArrowUpRight, DollarSign, Info, Package, TrendingUp, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  AccessOverlay,
  DataTable,
  FormDialog,
  type BreakdownPoint,
  type DataTableColumn,
  type FinancialTrendPoint,
} from "@/components/dashboard";
import type { TopCustomerRow } from "@/components/TopCustomersCard";
import { formatDateShort, formatMoney } from "@/lib/core/format";
import { buildShipmentColumns, type ShipmentRowLike } from "./ShipmentColumns";

export type RecentShipmentRow = ShipmentRowLike;

export interface RecentPaymentRow {
  id: number; type: string; amount: number; description: string; reference: string; invoice: string;
  partyName: string; partyType: string; category?: string; paymentMode?: string; createdAt: string;
}
export interface ReceivableCustomerRow {
  customer: string; shipments: number; totalSpent: number; avgOrderValue: number; currentBalance: number; lastShipmentDate: string | null;
}
export interface DestinationRevenuePoint { destination: string; revenue: number; shipments: number }
export interface MonthlyShipmentPoint { month: string; shipments: number; revenue: number }

export interface DashboardOverviewData {
  currency: string;
  totalShipments: number;
  totalUsers: number;
  totalCustomers: number;
  activeCustomers: number;
  inactiveCustomers: number;
  totalRevenue: number;
  newOrders: number;
  recentShipments: RecentShipmentRow[];
  recentPayments: RecentPaymentRow[];
  revenueByDestination: DestinationRevenuePoint[];
  monthlyShipments: MonthlyShipmentPoint[];
  percentageChanges: {
    shipmentPercentageChange: number; customerPercentageChange: number;
    revenuePercentageChange: number; receivablePercentageChange: number;
  };
  accountsData: {
    accountsReceivable: number; accountsPayable: number;
    receivableCustomers: ReceivableCustomerRow[]; monthlyAccountsData: FinancialTrendPoint[];
  };
  currentMonthData: { revenue: number; shipments: number; accountsReceivable: number; customers: number };
  topCustomers: TopCustomerRow[];
}

export interface AccountsAnalyticsResponse {
  range: { from: string; to: string } | null;
  monthlyAccountsData: FinancialTrendPoint[];
  expenseBreakdown: BreakdownPoint[];
  totalExpenses: number;
}

export const EMPTY_DASHBOARD_DATA: DashboardOverviewData = {
  currency: "PKR", totalShipments: 0, totalUsers: 0, totalCustomers: 0, activeCustomers: 0, inactiveCustomers: 0,
  totalRevenue: 0, newOrders: 0, recentShipments: [], recentPayments: [], revenueByDestination: [], monthlyShipments: [],
  percentageChanges: { shipmentPercentageChange: 0, customerPercentageChange: 0, revenuePercentageChange: 0, receivablePercentageChange: 0 },
  accountsData: { accountsReceivable: 0, accountsPayable: 0, receivableCustomers: [], monthlyAccountsData: [] },
  currentMonthData: { revenue: 0, shipments: 0, accountsReceivable: 0, customers: 0 },
  topCustomers: [],
};

export const EMPTY_ANALYTICS_DATA: AccountsAnalyticsResponse = {
  range: null, monthlyAccountsData: [], expenseBreakdown: [], totalExpenses: 0,
};

function ModalStatCard({ label, value, tone, icon }: { label: string; value: string | number; tone: string; icon: ReactNode }) {
  return (
    <div className={`p-4 rounded-xl border flex items-center justify-between ${tone}`}>
      <div>
        <p className="text-xs opacity-80">{label}</p>
        <p className="text-xl font-bold tabular-nums">{value}</p>
      </div>
      {icon}
    </div>
  );
}

export function RecentActivityCard({
  activeTab, onTabChange, shipments, payments, currency, loading, hasActivityFeature, hasActivityPermission,
}: {
  activeTab: "shipments" | "payments"; onTabChange: (tab: "shipments" | "payments") => void;
  shipments: RecentShipmentRow[]; payments: RecentPaymentRow[]; currency: string; loading: boolean;
  hasActivityFeature: boolean; hasActivityPermission: boolean;
}) {
  const router = useRouter();
  const shipmentColumns = useMemo(
    () => buildShipmentColumns<RecentShipmentRow>({ onOpenShipment: (id) => router.push(`/dashboard/shipments/${id}`), currency }),
    [currency, router]
  );

  const paymentColumns = useMemo<DataTableColumn<RecentPaymentRow>[]>(() => [
    { id: "date", header: "Date", className: "whitespace-nowrap text-xs tabular-nums", cell: (p) => formatDateShort(p.createdAt) },
    {
      id: "party", header: "Party", className: "whitespace-nowrap text-xs",
      cell: (p) => (
        <div>
          <div className="font-semibold text-slate-800 dark:text-slate-100">{p.partyName}</div>
          <div className="text-[10px] text-muted-foreground">{p.partyType}</div>
        </div>
      ),
    },
    { id: "category", header: "Category", className: "whitespace-nowrap text-xs", cell: (p) => p.category || "N/A" },
    { id: "description", header: "Description", className: "max-w-[200px] truncate text-xs text-muted-foreground", cell: (p) => p.description },
    { id: "reference", header: "Reference", className: "whitespace-nowrap font-mono text-xs", cell: (p) => p.reference },
    { id: "invoice", header: "Invoice", className: "whitespace-nowrap text-xs font-medium", cell: (p) => p.invoice },
    {
      id: "amount", header: "Amount", align: "right", className: "whitespace-nowrap text-xs font-bold tabular-nums",
      cell: (p) => (
        <span className={p.type === "INCOME" ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}>
          {formatMoney(p.amount, { currency, decimals: 0 })}
        </span>
      ),
    },
    { id: "mode", header: "Mode", className: "whitespace-nowrap text-xs text-muted-foreground", cell: (p) => p.paymentMode || "N/A" },
  ], [currency]);

  return (
    <div className="relative overflow-hidden rounded-2xl">
      <div className="bg-white dark:bg-slate-800 p-3.5 sm:p-4 rounded-2xl shadow-lg border border-gray-200 dark:border-gray-700">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex bg-gray-100 dark:bg-gray-700 rounded-lg p-1">
            {([["shipments", "Recent Shipments", Package], ["payments", "Recent Payments", DollarSign]] as const).map(([id, lbl, Icon]) => (
              <button
                key={id}
                type="button"
                onClick={() => onTabChange(id)}
                className={`px-3 py-1.5 text-sm font-medium rounded-md transition-colors flex items-center gap-2 cursor-pointer ${
                  activeTab === id ? "bg-white dark:bg-gray-600 text-indigo-600 dark:text-indigo-400 shadow-xs" : "text-gray-600 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200"
                }`}
              >
                <Icon className="w-4 h-4" /> {lbl}
              </button>
            ))}
          </div>
          <Button
            type="button" variant="ghost" size="sm"
            onClick={() => router.push(activeTab === "shipments" ? "/dashboard/shipments?status=All" : "/dashboard/accounts/payments?type=All")}
            className="text-indigo-600 dark:text-indigo-400 hover:text-indigo-700 gap-1.5"
          >
            View All <ArrowUpRight className="w-4 h-4" />
          </Button>
        </div>

        {activeTab === "shipments" ? (
          <DataTable data={shipments} columns={shipmentColumns} getRowId={(r) => r.id} loading={loading} skeletonRows={5} emptyTitle="No recent shipments found." emptyDescription="New bookings will appear here automatically." />
        ) : (
          <DataTable data={payments} columns={paymentColumns} getRowId={(r) => r.id} loading={loading} skeletonRows={5} emptyTitle="No recent payments found." emptyDescription="Recorded receipts and disbursements will appear here." />
        )}
      </div>

      {!hasActivityFeature ? (
        <AccessOverlay type="upgrade" message="Upgrade to unlock audit trail and recent activity logging." />
      ) : !hasActivityPermission ? (
        <AccessOverlay type="permission" message="You do not have permission to view recent activity tracking logs." />
      ) : null}
    </div>
  );
}

export function ReceivablesModal({
  open, onOpenChange, totalReceivable, customers, currency,
}: {
  open: boolean; onOpenChange: (o: boolean) => void; totalReceivable: number; customers: ReceivableCustomerRow[]; currency: string;
}) {
  const largest = customers.length > 0 ? Math.abs(Math.min(...customers.map((c) => c.currentBalance))) : 0;
  const columns = useMemo<DataTableColumn<ReceivableCustomerRow>[]>(() => [
    { id: "customer", header: "Customer", className: "font-medium", cell: (c) => c.customer },
    { id: "totalSpent", header: "Total spent", align: "right", className: "tabular-nums font-medium", cell: (c) => formatMoney(c.totalSpent, { currency, decimals: 0 }) },
    { id: "shipments", header: "Shipments", align: "right", className: "tabular-nums text-muted-foreground", cell: (c) => c.shipments.toLocaleString() },
    { id: "avg", header: "Avg order value", align: "right", className: "tabular-nums text-muted-foreground", cell: (c) => formatMoney(c.avgOrderValue, { currency, decimals: 0 }) },
    { id: "outstanding", header: "Outstanding", align: "right", className: "tabular-nums font-semibold text-rose-600 dark:text-rose-400", cell: (c) => formatMoney(Math.abs(c.currentBalance), { currency, decimals: 0 }) },
  ], [currency]);

  return (
    <FormDialog open={open} onOpenChange={onOpenChange} title="Accounts Receivable Details" description="Customers who owe you money" hideFooter maxWidthClass="sm:max-w-4xl">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <ModalStatCard label="Total Receivable" value={formatMoney(totalReceivable, { currency, decimals: 0 })} tone="bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200" icon={<DollarSign className="w-7 h-7 text-emerald-600" />} />
        <ModalStatCard label="Customers with Balances" value={customers.length} tone="bg-blue-50 dark:bg-blue-950/30 border-blue-200 dark:border-blue-800 text-blue-900 dark:text-blue-200" icon={<Users className="w-7 h-7 text-blue-600" />} />
        <ModalStatCard label="Largest Balance" value={formatMoney(largest, { currency, decimals: 0 })} tone="bg-orange-50 dark:bg-orange-950/30 border-orange-200 dark:border-orange-800 text-orange-900 dark:text-orange-200" icon={<TrendingUp className="w-7 h-7 text-orange-600" />} />
      </div>
      <DataTable data={customers} columns={columns} getRowId={(r, i) => `${r.customer}-${i}`} emptyTitle="No outstanding customer balances." emptyDescription="All customer accounts are settled." />
    </FormDialog>
  );
}

export function CustomersOverviewModal({
  open, onOpenChange, totalCustomers, activeCustomers, inactiveCustomers,
}: {
  open: boolean; onOpenChange: (o: boolean) => void; totalCustomers: number; activeCustomers: number; inactiveCustomers: number;
}) {
  const router = useRouter();
  const activePct = totalCustomers > 0 ? (activeCustomers / totalCustomers) * 100 : 0;

  return (
    <FormDialog open={open} onOpenChange={onOpenChange} title="Customer Overview" description="Active and inactive customer breakdown" hideFooter maxWidthClass="sm:max-w-3xl">
      <div className="flex justify-end">
        <Button type="button" size="sm" onClick={() => { onOpenChange(false); router.push("/dashboard/customers/inactive"); }} className="bg-orange-500 hover:bg-orange-600 text-white gap-2">
          <Users className="w-4 h-4" /> Check Inactive
        </Button>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <ModalStatCard label="Total Customers" value={totalCustomers.toLocaleString()} tone="bg-purple-50 dark:bg-purple-950/30 border-purple-200 dark:border-purple-800 text-purple-900 dark:text-purple-200" icon={<Users className="w-7 h-7 text-purple-600" />} />
        <ModalStatCard label="Active Customers" value={activeCustomers.toLocaleString()} tone="bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200" icon={<Activity className="w-7 h-7 text-emerald-600" />} />
        <ModalStatCard label="Inactive Customers" value={inactiveCustomers.toLocaleString()} tone="bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800 text-rose-900 dark:text-rose-200" icon={<Users className="w-7 h-7 text-rose-600" />} />
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-4 space-y-3">
          <h4 className="text-sm font-semibold">Customer Activity Rate</h4>
          <div className="flex justify-between text-sm">
            <span className="text-muted-foreground">Active Rate</span>
            <span className="font-bold text-emerald-600 tabular-nums">{activePct.toFixed(1)}%</span>
          </div>
          <div className="w-full bg-slate-200 dark:bg-slate-700 rounded-full h-2">
            <div className="bg-emerald-500 h-2 rounded-full transition-all duration-300" style={{ width: `${activePct}%` }} />
          </div>
        </div>
        <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-4 space-y-3 text-sm">
          <h4 className="font-semibold">Customer Status Summary</h4>
          <div className="flex justify-between"><span className="flex items-center gap-2 text-muted-foreground"><span className="w-2.5 h-2.5 bg-emerald-500 rounded-full" /> Active</span><span className="font-bold tabular-nums">{activeCustomers.toLocaleString()}</span></div>
          <div className="flex justify-between"><span className="flex items-center gap-2 text-muted-foreground"><span className="w-2.5 h-2.5 bg-rose-500 rounded-full" /> Inactive</span><span className="font-bold tabular-nums">{inactiveCustomers.toLocaleString()}</span></div>
        </div>
      </div>
      <div className="p-3.5 bg-blue-50 dark:bg-blue-950/30 rounded-xl border border-blue-200 dark:border-blue-800 flex items-start gap-3 text-xs text-blue-800 dark:text-blue-300">
        <Info className="w-4 h-4 shrink-0 mt-0.5 text-blue-500" />
        <p>Active customers are those with &ldquo;Active&rdquo; status in the system. Inactive customers have been marked as &ldquo;Inactive&rdquo; and may require attention or reactivation.</p>
      </div>
    </FormDialog>
  );
}
