"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { 
  Building2, RefreshCw, ShieldAlert, UserCheck, DollarSign, 
  Layers, Wallet, FileText, Receipt, ArrowUpRight, ArrowDownRight, 
  CheckCircle2, AlertTriangle, Lock, HelpCircle, ArrowRight,
  TrendingUp, Clock, Landmark
} from "lucide-react";
import { motion } from "framer-motion";
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer
} from "@/components/charts";

import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

import {
  isDemoOrg,
  isTrialOrg,
  getEffectiveExpiry,
  isTrialExpired,
  isExpiringSoon,
} from "@/lib/saas/trialStatus";

type Organization = {
  id: number;
  name: string;
  slug: string;
  status: string;
  currency: string;
  createdAt: string;
  memberCount: number;
  shipmentCount: number;
  plan: { code: string; name: string } | null;
  subscriptionStatus: string | null;
  currentPeriodEnd: string | null;
  trialEndsAt: string | null;
};

// Mock chart data matching the user's screenshot exactly
const chartData = [
  { name: "Jul 2025", revenue: 0 },
  { name: "Aug 2025", revenue: 0 },
  { name: "Sep 2025", revenue: 0 },
  { name: "Oct 2025", revenue: 0 },
  { name: "Nov 2025", revenue: 0 },
  { name: "Dec 2025", revenue: 0 },
  { name: "Jan 2026", revenue: 0 },
  { name: "Feb 2026", revenue: 0 },
  { name: "Mar 2026", revenue: 5 },
  { name: "Apr 2026", revenue: 78 },
  { name: "May 2026", revenue: 15 },
  { name: "Jun 2026", revenue: 5 },
];

function statusVariant(status: string): "default" | "secondary" | "destructive" | "outline" {
  switch (status) {
    case "active":
      return "default";
    case "trial":
      return "secondary";
    case "suspended":
      return "destructive";
    default:
      return "outline";
  }
}

type DashboardStats = {
  currency?: string;
  revenueThisMonth: number;
  revenueThisYear: number;
  activeSubsCount: number;
  gracePeriodCount: number;
  readOnlyCount: number;
  noSubCount: number;
  expiredTrialsCount?: number;
  chartData: { name: string; revenue: number }[];
  transactions: {
    id: number;
    organizationName: string;
    planName: string;
    amount: number;
    createdAt: string;
  }[];
};

export default function SaasOrganizationsPage() {
  const [orgs, setOrgs] = useState<Organization[]>([]);
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [forbidden, setForbidden] = useState(false);
  const [pendingId, setPendingId] = useState<number | null>(null);

  const loadOrgs = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/saas/organizations");
      if (res.status === 401 || res.status === 403) {
        setForbidden(true);
        setOrgs([]);
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load organizations");
      setForbidden(false);
      setOrgs(data.organizations ?? []);
      setStats(data.stats ?? null);
    } catch (err) {
      console.error(err);
      toast.error(err instanceof Error ? err.message : "Failed to load organizations");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOrgs();
  }, [loadOrgs]);

  const updateStatus = async (org: Organization, status: string) => {
    const verb = status === "suspended" ? "Suspend" : "Activate";
    if (!window.confirm(`${verb} "${org.name}"?`)) return;

    setPendingId(org.id);
    try {
      const res = await fetch(`/api/saas/organizations/${org.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Update failed");
      setOrgs((prev) =>
        prev.map((o) => (o.id === org.id ? { ...o, status: data.organization.status } : o))
      );
      toast.success(`${org.name} ${status === "suspended" ? "suspended" : "activated"}`);
      window.dispatchEvent(new Event("saas-alerts-updated"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Update failed");
    } finally {
      setPendingId(null);
    }
  };

  const markPaid = async (org: Organization) => {
    const input = window.prompt(
      `Mark "${org.name}" as paid for how many months?`,
      "1"
    );
    if (input === null) return;
    const months = parseInt(input, 10);
    if (isNaN(months) || months <= 0) {
      toast.error("Enter a valid number of months");
      return;
    }

    setPendingId(org.id);
    try {
      const res = await fetch(`/api/saas/organizations/${org.id}/billing`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ months }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Mark paid failed");
      const sub = data.organization?.subscription;
      setOrgs((prev) =>
        prev.map((o) =>
          o.id === org.id
            ? { ...o, status: data.organization.status, subscriptionStatus: sub?.status ?? o.subscriptionStatus }
            : o
        )
      );
      toast.success(`${org.name} marked paid for ${months} month(s)`);
      window.dispatchEvent(new Event("saas-alerts-updated"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Mark paid failed");
    } finally {
      setPendingId(null);
    }
  };

  if (forbidden) {
    return (
      <div className="p-6">
        <Card className="max-w-lg mx-auto mt-10">
          <CardContent className="flex flex-col items-center gap-3 py-10 text-center">
            <ShieldAlert className="h-10 w-10 text-destructive" />
            <h2 className="text-lg font-semibold">Access denied</h2>
            <p className="text-sm text-muted-foreground">
              This area is restricted to platform super administrators.
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  // Calculate dynamic stats (exclude internal demo accounts)
  const nowMs = Date.now();
  const expiredTrialOrgs = orgs.filter((o) => isTrialExpired(o, nowMs));
  const activeSubs = orgs.filter(
    (o) =>
      !isDemoOrg(o) &&
      !isTrialExpired(o, nowMs) &&
      (o.status === "active" || o.status === "trial")
  ).length;
  const noSubs = orgs.filter((o) => !isDemoOrg(o) && !o.plan).length;
  const suspendedCount = orgs.filter((o) => !isDemoOrg(o) && o.status === "suspended").length;

  // Calculate expiring subscriptions & trials dynamically (next 7 days, excluding demo)
  const expiringOrgs = orgs.filter((o) => isExpiringSoon(o, 7, nowMs));

  return (
    <div className="p-6 space-y-6 bg-slate-50/50 dark:bg-zinc-950/20 min-h-screen">
      
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight">SaaS Dashboard</h1>
          <p className="text-sm text-muted-foreground mt-1">
            SaaS platform revenue, subscriptions and wallet overview.
          </p>
        </div>
        
        {/* Quick Nav Row */}
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/dashboard/saas/manage-organizations">
            <Button variant="outline" size="sm" className="bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800">
              <Building2 className="h-4 w-4 mr-2 text-rose-500" />
              Organizations
            </Button>
          </Link>
          <Link href="/dashboard/saas/payment-proofs">
            <Button variant="outline" size="sm" className="bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800">
              <Landmark className="h-4 w-4 mr-2 text-violet-500" />
              Payments
            </Button>
          </Link>
          <Link href="/dashboard/saas/plans">
            <Button variant="outline" size="sm" className="bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800">
              <Layers className="h-4 w-4 mr-2 text-indigo-500" />
              Plans
            </Button>
          </Link>
          <Link href="/dashboard/saas/subscriptions">
            <Button variant="outline" size="sm" className="bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800">
              <FileText className="h-4 w-4 mr-2 text-blue-500" />
              Subscriptions
            </Button>
          </Link>
          <Link href="/dashboard/saas/wallets">
            <Button variant="outline" size="sm" className="bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800">
              <Wallet className="h-4 w-4 mr-2 text-emerald-500" />
              Wallets
            </Button>
          </Link>
          <Link href="/dashboard/saas/invoices">
            <Button variant="outline" size="sm" className="bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800">
              <Receipt className="h-4 w-4 mr-2 text-orange-500" />
              Invoices
            </Button>
          </Link>
          <Button variant="outline" size="sm" onClick={loadOrgs} disabled={loading}>
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          </Button>
        </div>
      </div>

      {/* Row of 6 Mini Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        
        {/* Revenue This Month */}
        <Card className="bg-white dark:bg-slate-950/50 hover:shadow-md transition-shadow">
          <CardContent className="p-2 flex items-center gap-3">
            <div className="w-8 h-8 rounded-full bg-emerald-50 dark:bg-emerald-950/30 flex items-center justify-center text-emerald-600 shrink-0">
              <DollarSign className="w-4.5 h-4.5" />
            </div>
            <div className="flex flex-col min-w-0">
              <span className="text-lg font-extrabold tracking-tight leading-none">
                {stats?.currency || "PKR"} {(stats ? stats.revenueThisMonth : 0.00).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </span>
              <span className="text-xs text-muted-foreground font-medium truncate mt-0.5">This Month</span>
            </div>
          </CardContent>
        </Card>

        {/* Revenue This Year */}
        <Card className="bg-white dark:bg-slate-950/50 hover:shadow-md transition-shadow">
          <CardContent className="p-2 flex items-center gap-3">
            <div className="w-8 h-8 rounded-full bg-blue-50 dark:bg-blue-950/30 flex items-center justify-center text-blue-600 shrink-0">
              <TrendingUp className="w-4.5 h-4.5" />
            </div>
            <div className="flex flex-col min-w-0">
              <span className="text-lg font-extrabold tracking-tight leading-none">
                {stats?.currency || "PKR"} {(stats ? stats.revenueThisYear : 0.00).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </span>
              <span className="text-xs text-muted-foreground font-medium truncate mt-0.5">This Year</span>
            </div>
          </CardContent>
        </Card>

        {/* Active Subscriptions */}
        <Card className="bg-white dark:bg-slate-950/50 hover:shadow-md transition-shadow">
          <CardContent className="p-2 flex items-center gap-3">
            <div className="w-8 h-8 rounded-full bg-teal-50 dark:bg-teal-950/30 flex items-center justify-center text-teal-600 shrink-0">
              <CheckCircle2 className="w-4.5 h-4.5" />
            </div>
            <div className="flex flex-col min-w-0">
              <span className="text-lg font-extrabold tracking-tight leading-none">
                {stats ? stats.activeSubsCount : activeSubs}
              </span>
              <span className="text-xs text-muted-foreground font-medium truncate mt-0.5">Active Subs</span>
            </div>
          </CardContent>
        </Card>

        {/* In Grace Period */}
        <Card className="bg-white dark:bg-slate-950/50 hover:shadow-md transition-shadow">
          <CardContent className="p-2 flex items-center gap-3">
            <div className="w-8 h-8 rounded-full bg-amber-50 dark:bg-amber-950/30 flex items-center justify-center text-amber-600 shrink-0">
              <AlertTriangle className="w-4.5 h-4.5" />
            </div>
            <div className="flex flex-col min-w-0">
              <span className="text-lg font-extrabold tracking-tight leading-none">
                {stats ? stats.gracePeriodCount : 0}
              </span>
              <span className="text-xs text-muted-foreground font-medium truncate mt-0.5">Grace Period</span>
            </div>
          </CardContent>
        </Card>

        {/* Read Only */}
        <Card className="bg-white dark:bg-slate-950/50 hover:shadow-md transition-shadow">
          <CardContent className="p-2 flex items-center gap-3">
            <div className="w-8 h-8 rounded-full bg-rose-50 dark:bg-rose-950/30 flex items-center justify-center text-rose-600 shrink-0">
              <Lock className="w-4.5 h-4.5" />
            </div>
            <div className="flex flex-col min-w-0">
              <span className="text-lg font-extrabold tracking-tight leading-none">
                {stats ? stats.readOnlyCount : suspendedCount}
              </span>
              <span className="text-xs text-muted-foreground font-medium truncate mt-0.5">Read Only</span>
            </div>
          </CardContent>
        </Card>

        {/* No Subscription */}
        <Card className="bg-white dark:bg-slate-950/50 hover:shadow-md transition-shadow">
          <CardContent className="p-2 flex items-center gap-3">
            <div className="w-8 h-8 rounded-full bg-slate-50 dark:bg-slate-900 flex items-center justify-center text-slate-500 shrink-0">
              <HelpCircle className="w-4.5 h-4.5" />
            </div>
            <div className="flex flex-col min-w-0">
              <span className="text-lg font-extrabold tracking-tight leading-none">
                {stats ? stats.noSubCount : noSubs}
              </span>
              <span className="text-xs text-muted-foreground font-medium truncate mt-0.5">No Sub</span>
            </div>
          </CardContent>
        </Card>

      </div>

      {/* Main Chart Area */}
      <Card className="bg-white dark:bg-slate-950/40 overflow-hidden">
        <CardContent className="p-6">
          <div className="flex justify-between items-start mb-6">
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">Last 12 Months</h2>
              <p className="text-xs text-muted-foreground">Revenue This Year</p>
            </div>
            <div className="text-right">
              <span className="text-3xl font-extrabold tracking-tight">
                {stats?.currency || "PKR"} {(stats ? stats.revenueThisYear : 0.00).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </span>
              <p className="text-xs text-muted-foreground">
                Revenue This Month: {stats?.currency || "PKR"} {(stats ? stats.revenueThisMonth : 0.00).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </p>
            </div>
          </div>

          <div className="h-64 w-full">
            {!stats || loading ? (
              <div className="h-full w-full flex flex-col items-center justify-center gap-3 bg-slate-50/50 dark:bg-slate-900/10 rounded-xl border border-dashed border-slate-200/50 dark:border-zinc-800/50 animate-pulse">
                <div className="h-7 w-7 rounded-full border-[3px] border-indigo-500 border-t-transparent animate-spin" />
                <span className="text-xs font-semibold text-slate-400 dark:text-zinc-500">Loading chart analytics...</span>
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={stats.chartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                  <defs>
                    <linearGradient id="purpleG" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#6366f1" stopOpacity={0.2}/>
                      <stop offset="95%" stopColor="#6366f1" stopOpacity={0}/>
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} strokeOpacity={0.15} />
                  <XAxis 
                    dataKey="name" 
                    tickLine={false} 
                    axisLine={false}
                    dy={10}
                    tick={{ fill: "#94a3b8", fontSize: 11 }}
                  />
                  <YAxis 
                    tickLine={false} 
                    axisLine={false} 
                    tickFormatter={(val: any) => `${stats?.currency || "PKR"} ${val}`}
                    tick={{ fill: "#94a3b8", fontSize: 11 }}
                  />
                  <Tooltip 
                    formatter={(value: any) => [`${stats?.currency || "PKR"} ${value}`, "Revenue"]}
                    contentStyle={{ 
                      background: "rgba(15, 23, 42, 0.9)", 
                      border: "none", 
                      borderRadius: "6px",
                      color: "#fff"
                    }}
                  />
                  <Area 
                    type="monotone" 
                    dataKey="revenue" 
                    stroke="#6366f1" 
                    strokeWidth={2}
                    fillOpacity={1} 
                    fill="url(#purpleG)" 
                  />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Expired Trials Alert Banner */}
      {expiredTrialOrgs.length > 0 && (
        <Card className="border-rose-300 dark:border-rose-800/80 bg-rose-50/70 dark:bg-rose-950/25 shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between pb-3 gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-full bg-rose-100 dark:bg-rose-900/50 flex items-center justify-center text-rose-600 dark:text-rose-400 shrink-0">
                <AlertTriangle className="h-4 w-4 animate-pulse" />
              </div>
              <div>
                <CardTitle className="text-base font-bold text-rose-900 dark:text-rose-200 flex items-center gap-2">
                  Expired Trials
                  <Badge variant="destructive" className="text-[11px] font-bold">
                    {expiredTrialOrgs.length}
                  </Badge>
                </CardTitle>
                <CardDescription className="text-xs text-rose-700/90 dark:text-rose-300/90">
                  These organizations have reached the end of their free trial and are currently write-blocked.
                </CardDescription>
              </div>
            </div>
            <Link
              href="/dashboard/saas/subscriptions?status=expired"
              className="text-xs text-rose-700 dark:text-rose-300 hover:underline flex items-center gap-1 font-semibold shrink-0"
            >
              Manage Expired <ArrowRight className="h-3 w-3" />
            </Link>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {expiredTrialOrgs.slice(0, 5).map((org) => {
              const expiry = getEffectiveExpiry(org);
              return (
                <div
                  key={org.id}
                  className="flex items-center justify-between rounded-lg bg-white/80 dark:bg-slate-950/60 border border-rose-200/70 dark:border-rose-900/60 px-3 py-2"
                >
                  <div>
                    <p className="font-semibold text-sm text-slate-900 dark:text-white">{org.name}</p>
                    <p className="text-xs text-muted-foreground">
                      Plan: {org.plan?.name || "Free Trial"}
                    </p>
                  </div>
                  <div className="text-right">
                    <span className="text-xs font-bold text-rose-600 dark:text-rose-400">
                      Trial Expired
                    </span>
                    <p className="text-[10px] text-muted-foreground">
                      {expiry ? `Ended ${expiry.toLocaleDateString()}` : ""}
                    </p>
                  </div>
                </div>
              );
            })}
            {expiredTrialOrgs.length > 5 && (
              <p className="text-xs text-rose-700 dark:text-rose-300 font-medium text-right">
                +{expiredTrialOrgs.length - 5} more expired trial{expiredTrialOrgs.length - 5 === 1 ? "" : "s"}
              </p>
            )}
          </CardContent>
        </Card>
      )}

      {/* Bottom Side-by-Side Blocks */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        
        {/* Expiring Soon (7 days) */}
        <Card className="bg-white dark:bg-slate-950/40">
          <CardHeader className="flex flex-row items-center justify-between pb-3">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-amber-500" />
              <CardTitle className="text-base font-bold">Expiring Soon (7 days)</CardTitle>
            </div>
            <Link href="/dashboard/saas/subscriptions" className="text-xs text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-1 font-medium">
              View All <ArrowRight className="h-3 w-3" />
            </Link>
          </CardHeader>
          <CardContent className="space-y-4">
            {expiringOrgs.length > 0 ? (
              expiringOrgs.map((org) => {
                const expiry = getEffectiveExpiry(org);
                const trial = isTrialOrg(org);
                return (
                  <div key={org.id} className="flex items-center justify-between border-b pb-2 last:border-0 last:pb-0">
                    <div>
                      <p className="font-semibold text-sm">{org.name}</p>
                      <p className="text-xs text-muted-foreground">
                        Plan: {org.plan?.name || (trial ? "Free Trial" : "N/A")}
                      </p>
                    </div>
                    <div className="text-right">
                      <span className="text-sm font-bold text-amber-600">
                        {trial ? "Trial Expiring" : "Expires Soon"}
                      </span>
                      <p className="text-[10px] text-muted-foreground">
                        {expiry ? expiry.toLocaleDateString() : ""}
                      </p>
                    </div>
                  </div>
                );
              })
            ) : (
              <div className="text-sm text-muted-foreground py-4 text-center">
                No subscriptions or trials are expiring in the next 7 days.
              </div>
            )}
          </CardContent>
        </Card>

        {/* Transaction History */}
        <Card className="bg-white dark:bg-slate-950/40">
          <CardHeader className="flex flex-row items-center justify-between pb-3">
            <div className="flex items-center gap-2">
              <Receipt className="h-4 w-4 text-emerald-500" />
              <CardTitle className="text-base font-bold">Transaction History</CardTitle>
            </div>
            <Link href="/dashboard/saas/invoices" className="text-xs text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-1 font-medium">
              View All <ArrowRight className="h-3 w-3" />
            </Link>
          </CardHeader>
          <CardContent className="space-y-4">
            {stats && stats.transactions.length > 0 ? (
              stats.transactions.map((tx) => (
                <div key={tx.id} className="flex items-center justify-between border-b pb-2 last:border-0 last:pb-0">
                  <div>
                    <p className="font-semibold text-sm">{tx.organizationName}</p>
                    <p className="text-xs text-muted-foreground">Plan: {tx.planName}</p>
                  </div>
                  <div className="text-right">
                    <span className="text-sm font-bold text-emerald-600">+{stats?.currency || "PKR"} {tx.amount.toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
                    <p className="text-[10px] text-muted-foreground">{new Date(tx.createdAt).toLocaleDateString()}</p>
                  </div>
                </div>
              ))
            ) : (
              <div className="text-sm text-muted-foreground py-4 text-center">
                No recent payment transactions recorded.
              </div>
            )}
          </CardContent>
        </Card>

      </div>

      {/* Organizations table removed and moved to its own page below SaaS Dashboard */}

    </div>
  );
}
