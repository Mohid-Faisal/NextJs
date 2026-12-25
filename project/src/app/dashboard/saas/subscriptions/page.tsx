"use client";

import { useEffect, useMemo, useState } from "react";
import { Activity, BadgePercent, CheckCircle2, Clock, CreditCard, FileText, Info } from "lucide-react";
import { toast } from "sonner";
import { DataTable, FilterBar, KpiGrid, PageHeader, SuperAdminGuard, type DataTableColumn } from "@/components/dashboard";
import { SaasIconBadge, saasJsonRequest, saasStatusVariant, useSaasOrgs, type SaasPlan } from "@/components/dashboard/saas/useSaasOrgs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useApiQuery, useTableState } from "@/hooks";
import { getEffectiveExpiry, isDemoOrg, isTrialExpired, isTrialOrg } from "@/lib/saas/trialStatus";

interface SubscriptionRecord {
  id: number; orgName: string; planCode: string; planName: string; planPrice: number;
  status: string; orgStatus: string; startDate: string; nextRenewal: string; isDemo: boolean; isExpired: boolean;
}

const ALLOWED_STATUSES = ["all", "active", "trialing", "expired", "suspended", "canceled", "inactive", "demo"];
const STATUS_OPTIONS = [
  { value: "all", label: "All Statuses" }, { value: "active", label: "Active" }, { value: "trialing", label: "Trialing" },
  { value: "expired", label: "Expired" }, { value: "suspended", label: "Suspended" }, { value: "canceled", label: "Canceled" },
  { value: "inactive", label: "Inactive" }, { value: "demo", label: "Demo" },
];
const EMPTY_PLANS: SaasPlan[] = [];

const COLUMNS: DataTableColumn<SubscriptionRecord>[] = [
  {
    id: "orgName", header: "Organization", className: "font-semibold",
    cell: (sub) => (
      <div className="flex items-center gap-2">
        <span>{sub.orgName}</span>
        {sub.isDemo && <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-blue-100 dark:bg-blue-950/60 text-blue-800 dark:text-blue-300 border border-blue-200 dark:border-blue-900">Demo Account</span>}
      </div>
    ),
  },
  { id: "planName", header: "Current Plan", className: "capitalize", cell: (sub) => sub.planName },
  {
    id: "status", header: "Status",
    cell: (sub) => sub.isDemo
      ? <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-900">Demo (No Sub)</span>
      : <Badge variant={saasStatusVariant(sub.status)} className="capitalize">{sub.status}</Badge>,
  },
  { id: "price", header: "Price", className: "font-medium", cell: (sub) => (sub.isDemo ? <span className="text-muted-foreground text-xs">$0.00 (Demo)</span> : `$${sub.planPrice}`) },
  { id: "startDate", header: "Started On", cell: (sub) => sub.startDate },
  {
    id: "nextRenewal", header: "Next Renewal",
    cell: (sub) => sub.isDemo ? <span className="text-xs text-muted-foreground">Perpetual (No Renewal)</span>
      : sub.isExpired ? <span className="text-xs font-semibold text-rose-600 dark:text-rose-400">Ended {sub.nextRenewal}</span> : sub.nextRenewal,
  },
];

function SaasSubscriptionsContent() {
  const { organizations: orgs, loading, refreshing, refetch } = useSaasOrgs();
  const { data: plansData } = useApiQuery<SaasPlan[], { plans?: SaasPlan[] }>("/api/plans", undefined, { initialData: EMPTY_PLANS, select: (r) => r.plans ?? [] });
  const plans = plansData ?? EMPTY_PLANS;

  const table = useTableState<string, number>({ initialPageSize: 10 });
  const [statusFilter, setStatusFilter] = useState("all");
  const [planFilter, setPlanFilter] = useState("all");
  const [selectedSub, setSelectedSub] = useState<SubscriptionRecord | null>(null);
  const [selectedPlanCode, setSelectedPlanCode] = useState("");
  const [selectedOrgStatus, setSelectedOrgStatus] = useState("active");
  const [extensionMonths, setExtensionMonths] = useState("1");
  const [savingManage, setSavingManage] = useState(false);

  useEffect(() => {
    const initial = new URLSearchParams(window.location.search).get("status");
    if (initial && ALLOWED_STATUSES.includes(initial)) setStatusFilter(initial);
  }, []);

  const subscriptions = useMemo<SubscriptionRecord[]>(() => {
    const nowMs = Date.now();
    return orgs.map((org) => {
      const demo = isDemoOrg(org);
      const trial = isTrialOrg(org);
      const expired = isTrialExpired(org, nowMs);
      const expiry = getEffectiveExpiry(org);
      const fallbackTrial = new Date(new Date(org.createdAt).getTime() + 7 * 86_400_000).toLocaleDateString();
      return {
        id: org.id, orgName: org.name, planCode: org.plan?.code || "",
        planName: demo ? "Demo (No Subscription)" : org.plan?.name || "Free Trial",
        planPrice: demo ? 0 : org.plan?.priceMonthlyUsd ?? 0,
        status: demo ? "demo" : expired ? "expired" : org.subscriptionStatus || (org.status === "suspended" ? "suspended" : org.status === "trial" ? "trialing" : "inactive"),
        orgStatus: org.status || "trial",
        startDate: new Date(org.createdAt).toLocaleDateString(),
        nextRenewal: demo ? "Perpetual (Demo)" : expiry ? expiry.toLocaleDateString() : trial ? fallbackTrial : "N/A",
        isDemo: demo, isExpired: expired,
      };
    });
  }, [orgs]);

  const filtered = useMemo(() => {
    const q = table.debouncedSearch.toLowerCase();
    return subscriptions.filter((s) =>
      (statusFilter === "all" || s.status === statusFilter) &&
      (planFilter === "all" || s.planCode === planFilter) &&
      (!q || s.orgName.toLowerCase().includes(q) || s.planName.toLowerCase().includes(q) || s.status.toLowerCase().includes(q))
    );
  }, [subscriptions, table.debouncedSearch, statusFilter, planFilter]);

  const planFilterOptions = useMemo(() => {
    const map = new Map<string, string>();
    subscriptions.forEach((s) => { if (s.planCode) map.set(s.planCode, s.planName); });
    return [{ value: "all", label: "All Plans" }, ...Array.from(map.entries()).map(([value, label]) => ({ value, label }))];
  }, [subscriptions]);

  const runManageAction = async (url: string, method: "POST" | "PATCH", body: Record<string, unknown>, successMsg: string, errMsg: string) => {
    setSavingManage(true);
    const data = await saasJsonRequest<{ success?: boolean }>(url, method, body, errMsg);
    setSavingManage(false);
    if (data?.success !== false && data) {
      toast.success(successMsg);
      setSelectedSub(null);
      window.dispatchEvent(new Event("saas-alerts-updated"));
      await refetch();
    }
  };

  const paidSubs = subscriptions.filter((s) => s.status === "active" && !s.isDemo);
  const mrr = paidSubs.reduce((acc, s) => acc + s.planPrice, 0);
  const trialSubs = subscriptions.filter((s) => s.status === "trialing" && !s.isDemo);
  const expiredSubs = subscriptions.filter((s) => s.status === "expired" && !s.isDemo);
  const nonDemoSubs = subscriptions.filter((s) => !s.isDemo);
  const demoCount = subscriptions.length - nonDemoSubs.length;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Tenant Subscriptions" description="Overview of all active and past tenant subscriptions."
        backHref="/dashboard/saas/organizations" icon={<SaasIconBadge tone="blue"><FileText className="h-5 w-5" /></SaasIconBadge>}
        onRefresh={() => void refetch()} refreshing={refreshing}
      />

      <KpiGrid
        columns={3} loading={loading && orgs.length === 0}
        items={[
          { id: "mrr", title: "Monthly Recurring Revenue (MRR)", value: `$${mrr.toLocaleString("en-US", { minimumFractionDigits: 2 })}`, subtitle: `From ${paidSubs.length} active paid subscription${paidSubs.length === 1 ? "" : "s"}`, icon: <BadgePercent className="h-5 w-5" /> },
          {
            id: "trials", title: "Trial Accounts", value: trialSubs.length,
            subtitle: expiredSubs.length > 0 ? `Active 7-day trials • ${expiredSubs.length} expired (click to filter)` : "Active 7-day trials",
            icon: <Clock className="h-5 w-5" />,
            iconBgClass: expiredSubs.length > 0 ? "bg-rose-50 text-rose-600 dark:bg-rose-950/40 dark:text-rose-400" : undefined,
            active: statusFilter === "expired",
            onClick: expiredSubs.length > 0 ? () => { setStatusFilter((p) => (p === "expired" ? "all" : "expired")); table.setPage(1); } : undefined,
          },
          { id: "total", title: "Total Subscriptions", value: nonDemoSubs.length, subtitle: demoCount > 0 ? `Active client tenants (${demoCount} demo excluded)` : "All tenants on database", icon: <Activity className="h-5 w-5" /> },
        ]}
      />

      <FilterBar
        search={table.searchTerm} onSearchChange={table.setSearchTerm} searchPlaceholder="Search organization or plan..."
        filters={[
          { id: "status", value: statusFilter, onChange: (v) => { setStatusFilter(v); table.setPage(1); }, options: STATUS_OPTIONS },
          { id: "plan", value: planFilter, onChange: (v) => { setPlanFilter(v); table.setPage(1); }, options: planFilterOptions },
        ]}
      />

      <DataTable
        data={table.paginate(filtered)} columns={COLUMNS} getRowId={(s) => s.id} loading={loading}
        emptyTitle="No subscriptions match your filters"
        rowClassName={(s) => (s.isDemo ? "bg-slate-50/50 dark:bg-slate-900/20" : s.isExpired ? "bg-rose-50/50 dark:bg-rose-950/15" : "")}
        rowActions={(sub) => (
          <Button variant="outline" size="sm" onClick={() => {
            setSelectedSub(sub);
            setSelectedPlanCode(sub.planCode || plans[0]?.code || "");
            setSelectedOrgStatus(["active", "trial", "suspended"].includes(sub.orgStatus) ? sub.orgStatus : "trial");
            setExtensionMonths("1");
          }}>
            {sub.isDemo ? "Demo Info" : "Manage"}
          </Button>
        )}
        pagination={{ page: table.page, totalPages: table.getTotalPages(filtered.length), total: filtered.length, pageSize: table.pageSize, onPageChange: table.setPage, onPageSizeChange: table.setPageSize, entityName: "subscriptions" }}
      />

      <Dialog open={Boolean(selectedSub)} onOpenChange={(o) => !o && setSelectedSub(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {selectedSub?.isDemo ? <><Info className="h-5 w-5 text-blue-600" />Demo Workspace Info</> : <><CreditCard className="h-5 w-5 text-indigo-600" />Manage Subscription</>}
            </DialogTitle>
            <DialogDescription>{selectedSub?.orgName}</DialogDescription>
          </DialogHeader>

          {selectedSub?.isDemo ? (
            <div className="space-y-3 py-2 text-sm text-muted-foreground">
              <p><strong>{selectedSub.orgName}</strong> is an internal shared demo workspace. It is excluded from MRR and has no billing cycle or renewal date.</p>
              <DialogFooter><Button variant="outline" onClick={() => setSelectedSub(null)}>Close</Button></DialogFooter>
            </div>
          ) : selectedSub ? (
            <div className="space-y-4 py-2">
              <div className="grid grid-cols-2 gap-3 rounded-lg border bg-muted/30 p-3 text-xs">
                <div><span className="text-muted-foreground block">Current Plan</span><span className="font-semibold capitalize">{selectedSub.planName}</span></div>
                <div><span className="text-muted-foreground block">Subscription Status</span><span className="font-semibold capitalize">{selectedSub.status}</span></div>
                <div><span className="text-muted-foreground block">Started On</span><span className="font-semibold">{selectedSub.startDate}</span></div>
                <div><span className="text-muted-foreground block">Next Renewal</span><span className="font-semibold">{selectedSub.nextRenewal}</span></div>
              </div>

              <div className="space-y-3 rounded-lg border p-4">
                <div className="text-sm font-semibold flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-emerald-600" />Activate / Extend Subscription</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label className="text-xs">Plan</Label>
                    <Select value={selectedPlanCode} onValueChange={setSelectedPlanCode}>
                      <SelectTrigger><SelectValue placeholder="Select plan" /></SelectTrigger>
                      <SelectContent>{plans.map((p) => <SelectItem key={p.code} value={p.code}>{p.name}</SelectItem>)}</SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">Duration</Label>
                    <Select value={extensionMonths} onValueChange={setExtensionMonths}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="1">1 Month</SelectItem><SelectItem value="3">3 Months</SelectItem>
                        <SelectItem value="6">6 Months</SelectItem><SelectItem value="12">12 Months</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <Button type="button" disabled={savingManage} className="w-full bg-indigo-600 hover:bg-indigo-700 text-white" onClick={() => {
                  const months = parseInt(extensionMonths, 10) || 1;
                  void runManageAction(
                    `/api/saas/organizations/${selectedSub.id}/billing`, "POST",
                    { months, ...(selectedPlanCode ? { planCode: selectedPlanCode } : {}) },
                    `Activated ${selectedSub.orgName} for ${months} month${months === 1 ? "" : "s"}`, "Failed to update subscription"
                  );
                }}>
                  {savingManage ? "Updating..." : "Mark Paid & Activate / Extend"}
                </Button>
              </div>

              <div className="space-y-3 rounded-lg border p-4">
                <Label className="text-sm font-semibold block">Organization Access Status</Label>
                <div className="flex gap-2">
                  <Select value={selectedOrgStatus} onValueChange={setSelectedOrgStatus}>
                    <SelectTrigger className="flex-1"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="active">Active</SelectItem><SelectItem value="trial">Trial</SelectItem><SelectItem value="suspended">Suspended</SelectItem>
                    </SelectContent>
                  </Select>
                  <Button type="button" variant="outline" disabled={savingManage} onClick={() =>
                    void runManageAction(
                      `/api/saas/organizations/${selectedSub.id}`, "PATCH", { status: selectedOrgStatus },
                      `Updated ${selectedSub.orgName} status to ${selectedOrgStatus}`, "Failed to update organization status"
                    )
                  }>Save Status</Button>
                </div>
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default function SaasSubscriptionsPage() {
  return <SuperAdminGuard><SaasSubscriptionsContent /></SuperAdminGuard>;
}
