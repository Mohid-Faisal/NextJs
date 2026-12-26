"use client";

import Link from "next/link";
import {
  AlertTriangle, ArrowRight, Building2, CheckCircle2, Clock, DollarSign, FileText,
  HelpCircle, Landmark, Layers, Lock, Receipt, TrendingUp, Truck, Wallet,
} from "lucide-react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "@/components/charts";
import { KpiGrid, PageHeader, SuperAdminGuard } from "@/components/dashboard";
import { useSaasOrgs } from "@/components/dashboard/saas/useSaasOrgs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getEffectiveExpiry, isDemoOrg, isExpiringSoon, isTrialExpired, isTrialOrg } from "@/lib/saas/trialStatus";

const QUICK_NAV = [
  { href: "/dashboard/saas/manage-organizations", label: "Organizations", icon: <Building2 className="h-4 w-4 text-rose-500" /> },
  { href: "/dashboard/saas/payment-proofs", label: "Payments", icon: <Landmark className="h-4 w-4 text-violet-500" /> },
  { href: "/dashboard/saas/plans", label: "Plans", icon: <Layers className="h-4 w-4 text-indigo-500" /> },
  { href: "/dashboard/saas/subscriptions", label: "Subscriptions", icon: <FileText className="h-4 w-4 text-blue-500" /> },
  { href: "/dashboard/saas/wallets", label: "Wallets", icon: <Wallet className="h-4 w-4 text-emerald-500" /> },
  { href: "/dashboard/saas/invoices", label: "Invoices", icon: <Receipt className="h-4 w-4 text-orange-500" /> },
  { href: "/dashboard/saas/carriers", label: "Carriers", icon: <Truck className="h-4 w-4 text-amber-500" /> },
];

function SaasOrganizationsContent() {
  const { organizations: orgs, stats, loading, refreshing, refetch } = useSaasOrgs();
  const currency = stats?.currency || "PKR";
  const formatCur = (n: number) => `${currency} ${n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const nowMs = Date.now();
  const expiredTrialOrgs = orgs.filter((o) => isTrialExpired(o, nowMs));
  const activeSubs = orgs.filter((o) => !isDemoOrg(o) && !isTrialExpired(o, nowMs) && (o.status === "active" || o.status === "trial")).length;
  const noSubs = orgs.filter((o) => !isDemoOrg(o) && !o.plan).length;
  const suspendedCount = orgs.filter((o) => !isDemoOrg(o) && o.status === "suspended").length;
  const expiringOrgs = orgs.filter((o) => isExpiringSoon(o, 7, nowMs));

  return (
    <div className="space-y-6">
      <PageHeader
        title="SaaS Dashboard"
        description="SaaS platform revenue, subscriptions and wallet overview."
        onRefresh={() => void refetch()}
        refreshing={refreshing}
        actions={QUICK_NAV.map((item) => (
          <Button key={item.href} asChild variant="outline" size="sm" className="h-9 gap-1.5">
            <Link href={item.href}>{item.icon}<span>{item.label}</span></Link>
          </Button>
        ))}
      />

      <KpiGrid
        columns={6}
        loading={loading && !stats}
        items={[
          { id: "month", title: "This Month", value: formatCur(stats?.revenueThisMonth ?? 0), icon: <DollarSign className="h-4 w-4" />, iconBgClass: "bg-emerald-50 text-emerald-600 dark:bg-emerald-950/30 dark:text-emerald-400" },
          { id: "year", title: "This Year", value: formatCur(stats?.revenueThisYear ?? 0), icon: <TrendingUp className="h-4 w-4" />, iconBgClass: "bg-blue-50 text-blue-600 dark:bg-blue-950/30 dark:text-blue-400" },
          { id: "active", title: "Active Subs", value: stats ? stats.activeSubsCount : activeSubs, icon: <CheckCircle2 className="h-4 w-4" />, iconBgClass: "bg-teal-50 text-teal-600 dark:bg-teal-950/30 dark:text-teal-400" },
          { id: "grace", title: "Grace Period", value: stats?.gracePeriodCount ?? 0, icon: <AlertTriangle className="h-4 w-4" />, iconBgClass: "bg-amber-50 text-amber-600 dark:bg-amber-950/30 dark:text-amber-400" },
          { id: "readonly", title: "Read Only", value: stats ? stats.readOnlyCount : suspendedCount, icon: <Lock className="h-4 w-4" />, iconBgClass: "bg-rose-50 text-rose-600 dark:bg-rose-950/30 dark:text-rose-400" },
          { id: "nosub", title: "No Sub", value: stats ? stats.noSubCount : noSubs, icon: <HelpCircle className="h-4 w-4" />, iconBgClass: "bg-slate-100 text-slate-600 dark:bg-zinc-800 dark:text-slate-400" },
        ]}
      />

      <Card className="overflow-hidden">
        <CardContent className="p-6">
          <div className="flex justify-between items-start mb-6 gap-4">
            <div>
              <h2 className="text-lg font-bold">Last 12 Months</h2>
              <p className="text-xs text-muted-foreground">Revenue This Year</p>
            </div>
            <div className="text-right">
              <span className="text-2xl sm:text-3xl font-bold">{formatCur(stats?.revenueThisYear ?? 0)}</span>
              <p className="text-xs text-muted-foreground">Revenue This Month: {formatCur(stats?.revenueThisMonth ?? 0)}</p>
            </div>
          </div>

          <div className="h-64 w-full">
            {!stats || loading ? (
              <div className="h-full w-full flex flex-col items-center justify-center gap-3 bg-slate-50/50 dark:bg-zinc-900/20 rounded-xl border border-dashed animate-pulse">
                <div className="h-7 w-7 rounded-full border-[3px] border-indigo-500 border-t-transparent animate-spin" />
                <span className="text-xs font-semibold text-muted-foreground">Loading chart analytics...</span>
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={stats.chartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                  <defs>
                    <linearGradient id="saasRevGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#6366f1" stopOpacity={0.2} />
                      <stop offset="95%" stopColor="#6366f1" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} strokeOpacity={0.15} />
                  <XAxis dataKey="name" tickLine={false} axisLine={false} dy={10} tick={{ fill: "#94a3b8", fontSize: 11 }} />
                  <YAxis tickLine={false} axisLine={false} tickFormatter={(val: number) => `${currency} ${val}`} tick={{ fill: "#94a3b8", fontSize: 11 }} />
                  <Tooltip formatter={(value: number | string) => [`${currency} ${value}`, "Revenue"]} contentStyle={{ background: "rgba(15, 23, 42, 0.9)", border: "none", borderRadius: "6px", color: "#fff" }} />
                  <Area type="monotone" dataKey="revenue" stroke="#6366f1" strokeWidth={2} fillOpacity={1} fill="url(#saasRevGrad)" />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </CardContent>
      </Card>

      {expiredTrialOrgs.length > 0 && (
        <Card className="border-rose-300 dark:border-rose-800/80 bg-rose-50/70 dark:bg-rose-950/25">
          <CardHeader className="flex flex-row items-center justify-between pb-3 gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-full bg-rose-100 dark:bg-rose-900/50 flex items-center justify-center text-rose-600 dark:text-rose-400 shrink-0">
                <AlertTriangle className="h-4 w-4 animate-pulse" />
              </div>
              <div>
                <CardTitle className="text-base font-bold text-rose-900 dark:text-rose-200 flex items-center gap-2">
                  Expired Trials <Badge variant="destructive" className="text-[11px]">{expiredTrialOrgs.length}</Badge>
                </CardTitle>
                <CardDescription className="text-xs text-rose-700/90 dark:text-rose-300/90">
                  These organizations have reached the end of their free trial and are currently write-blocked.
                </CardDescription>
              </div>
            </div>
            <Link href="/dashboard/saas/subscriptions?status=expired" className="text-xs text-rose-700 dark:text-rose-300 hover:underline flex items-center gap-1 font-semibold shrink-0">
              Manage Expired <ArrowRight className="h-3 w-3" />
            </Link>
          </CardHeader>
          <CardContent className="space-y-2">
            {expiredTrialOrgs.slice(0, 5).map((org) => {
              const expiry = getEffectiveExpiry(org);
              return (
                <div key={org.id} className="flex items-center justify-between rounded-lg bg-white/80 dark:bg-slate-950/60 border border-rose-200/70 dark:border-rose-900/60 px-3 py-2">
                  <div><p className="font-semibold text-sm">{org.name}</p><p className="text-xs text-muted-foreground">Plan: {org.plan?.name || "Free Trial"}</p></div>
                  <div className="text-right">
                    <span className="text-xs font-bold text-rose-600 dark:text-rose-400">Trial Expired</span>
                    <p className="text-[10px] text-muted-foreground">{expiry ? `Ended ${expiry.toLocaleDateString()}` : ""}</p>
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

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-3">
            <CardTitle className="text-base font-bold flex items-center gap-2"><Clock className="h-4 w-4 text-amber-500" />Expiring Soon (7 days)</CardTitle>
            <Link href="/dashboard/saas/subscriptions" className="text-xs text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-1 font-medium">View All <ArrowRight className="h-3 w-3" /></Link>
          </CardHeader>
          <CardContent className="space-y-3">
            {expiringOrgs.length > 0 ? expiringOrgs.map((org) => {
              const expiry = getEffectiveExpiry(org);
              const trial = isTrialOrg(org);
              return (
                <div key={org.id} className="flex items-center justify-between border-b pb-2 last:border-0 last:pb-0">
                  <div><p className="font-semibold text-sm">{org.name}</p><p className="text-xs text-muted-foreground">Plan: {org.plan?.name || (trial ? "Free Trial" : "N/A")}</p></div>
                  <div className="text-right">
                    <span className="text-sm font-bold text-amber-600">{trial ? "Trial Expiring" : "Expires Soon"}</span>
                    <p className="text-[10px] text-muted-foreground">{expiry ? expiry.toLocaleDateString() : ""}</p>
                  </div>
                </div>
              );
            }) : <p className="text-sm text-muted-foreground py-4 text-center">No subscriptions or trials are expiring in the next 7 days.</p>}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-3">
            <CardTitle className="text-base font-bold flex items-center gap-2"><Receipt className="h-4 w-4 text-emerald-500" />Transaction History</CardTitle>
            <Link href="/dashboard/saas/invoices" className="text-xs text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-1 font-medium">View All <ArrowRight className="h-3 w-3" /></Link>
          </CardHeader>
          <CardContent className="space-y-3">
            {stats && stats.transactions.length > 0 ? stats.transactions.map((tx) => (
              <div key={tx.id} className="flex items-center justify-between border-b pb-2 last:border-0 last:pb-0">
                <div><p className="font-semibold text-sm">{tx.organizationName}</p><p className="text-xs text-muted-foreground">Plan: {tx.planName}</p></div>
                <div className="text-right">
                  <span className="text-sm font-bold text-emerald-600">+{formatCur(tx.amount)}</span>
                  <p className="text-[10px] text-muted-foreground">{new Date(tx.createdAt).toLocaleDateString()}</p>
                </div>
              </div>
            )) : <p className="text-sm text-muted-foreground py-4 text-center">No recent payment transactions recorded.</p>}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

export default function SaasOrganizationsPage() {
  return <SuperAdminGuard><SaasOrganizationsContent /></SuperAdminGuard>;
}
