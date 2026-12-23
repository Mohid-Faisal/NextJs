"use client";

import { getClientSession } from "@/lib/clientSession";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { FileText, ShieldAlert, BadgePercent, Clock, Activity, RefreshCw, ArrowLeft, Info, CreditCard, CheckCircle2, Search } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { TablePagination, TablePageSize } from "@/components/TablePagination";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import {
  isDemoOrg,
  isTrialOrg,
  getEffectiveExpiry,
  isTrialExpired,
} from "@/lib/saas/trialStatus";

type SubscriptionRecord = {
  id: number;
  orgName: string;
  planCode: string;
  planName: string;
  planPrice: number;
  status: string;
  orgStatus: string;
  startDate: string;
  nextRenewal: string;
  isDemo?: boolean;
  isExpired?: boolean;
};

type PlanOption = {
  id: number;
  code: string;
  name: string;
  priceMonthlyUsd: number;
};

export default function SaasSubscriptionsPage() {
  const [subscriptions, setSubscriptions] = useState<SubscriptionRecord[]>([]);
  const [plans, setPlans] = useState<PlanOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [mounted, setMounted] = useState(false);

  // Filter & pagination state
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [planFilter, setPlanFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<TablePageSize>(10);

  // Manage modal state
  const [selectedSub, setSelectedSub] = useState<SubscriptionRecord | null>(null);
  const [selectedPlanCode, setSelectedPlanCode] = useState<string>("");
  const [selectedOrgStatus, setSelectedOrgStatus] = useState<string>("active");
  const [extensionMonths, setExtensionMonths] = useState<string>("1");
  const [savingManage, setSavingManage] = useState(false);

  useEffect(() => {
    setMounted(true);
    const initialStatus = new URLSearchParams(window.location.search).get("status");
    if (
      initialStatus &&
      ["all", "active", "trialing", "expired", "suspended", "canceled", "inactive", "demo"].includes(
        initialStatus
      )
    ) {
      setStatusFilter(initialStatus);
    }
    getClientSession().then((user) => {
      setIsSuperAdmin(!!user && user.platformRole === "SUPER_ADMIN");
    });
  }, []);

  const loadSubscriptions = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/saas/organizations");
      const data = await res.json();
      if (res.ok && data.organizations) {
        const nowMs = Date.now();
        const mappedSubs = data.organizations.map((org: any) => {
          const isDemo = isDemoOrg(org);
          const planPrice = isDemo ? 0 : (org.plan?.priceMonthlyUsd ?? 0);
          const trialOrg = isTrialOrg(org);
          const expired = isTrialExpired(org, nowMs);
          const effectiveExpiry = getEffectiveExpiry(org);
          const fallbackTrialDate = new Date(
            new Date(org.createdAt).getTime() + 7 * 24 * 60 * 60 * 1000
          ).toLocaleDateString();
          const nextRenewal = isDemo
            ? "Perpetual (Demo)"
            : effectiveExpiry
              ? effectiveExpiry.toLocaleDateString()
              : trialOrg
                ? fallbackTrialDate
                : "N/A";

          return {
            id: org.id,
            orgName: org.name,
            planCode: org.plan?.code || "",
            planName: isDemo ? "Demo (No Subscription)" : (org.plan?.name || "Free Trial"),
            planPrice,
            status: isDemo
              ? "demo"
              : expired
                ? "expired"
                : (org.subscriptionStatus || (org.status === "suspended" ? "suspended" : org.status === "trial" ? "trialing" : "inactive")),
            orgStatus: org.status || "trial",
            startDate: new Date(org.createdAt).toLocaleDateString(),
            nextRenewal,
            isDemo,
            isExpired: expired,
          };
        });
        setSubscriptions(mappedSubs);
      } else {
        toast.error("Failed to load subscriptions");
      }
    } catch {
      toast.error("An error occurred loading subscriptions");
    } finally {
      setLoading(false);
    }
  };

  const loadPlans = async () => {
    try {
      const res = await fetch("/api/plans");
      const data = await res.json();
      if (res.ok && Array.isArray(data.plans)) {
        setPlans(data.plans);
      }
    } catch {
      // Non-blocking: plan dropdown will fallback to current plan if unavailable
    }
  };

  useEffect(() => {
    if (isSuperAdmin) {
      loadSubscriptions();
      loadPlans();
    }
  }, [isSuperAdmin]);

  const openManageDialog = (sub: SubscriptionRecord) => {
    setSelectedSub(sub);
    setSelectedPlanCode(sub.planCode || plans[0]?.code || "");
    setSelectedOrgStatus(
      sub.orgStatus === "active" || sub.orgStatus === "trial" || sub.orgStatus === "suspended"
        ? sub.orgStatus
        : "trial"
    );
    setExtensionMonths("1");
  };

  const handleActivateOrExtend = async () => {
    if (!selectedSub) return;
    setSavingManage(true);
    try {
      const monthsNum = parseInt(extensionMonths, 10) || 1;
      const res = await fetch(`/api/saas/organizations/${selectedSub.id}/billing`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          months: monthsNum,
          ...(selectedPlanCode ? { planCode: selectedPlanCode } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        toast.error(data.error || "Failed to update subscription");
        return;
      }
      toast.success(
        `Activated ${selectedSub.orgName} for ${monthsNum} month${monthsNum === 1 ? "" : "s"}`
      );
      setSelectedSub(null);
      window.dispatchEvent(new Event("saas-alerts-updated"));
      await loadSubscriptions();
    } catch {
      toast.error("Failed to update subscription");
    } finally {
      setSavingManage(false);
    }
  };

  const handleUpdateOrgStatus = async () => {
    if (!selectedSub) return;
    setSavingManage(true);
    try {
      const res = await fetch(`/api/saas/organizations/${selectedSub.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: selectedOrgStatus }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        toast.error(data.error || "Failed to update organization status");
        return;
      }
      toast.success(`Updated ${selectedSub.orgName} status to ${selectedOrgStatus}`);
      setSelectedSub(null);
      window.dispatchEvent(new Event("saas-alerts-updated"));
      await loadSubscriptions();
    } catch {
      toast.error("Failed to update organization status");
    } finally {
      setSavingManage(false);
    }
  };

  useEffect(() => {
    setPage(1);
  }, [searchTerm, statusFilter, planFilter]);

  const filteredSubscriptions = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return subscriptions.filter((sub) => {
      if (statusFilter !== "all" && sub.status !== statusFilter) return false;
      if (planFilter !== "all" && sub.planCode !== planFilter) return false;
      if (
        q &&
        !sub.orgName.toLowerCase().includes(q) &&
        !sub.planName.toLowerCase().includes(q) &&
        !sub.status.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [subscriptions, searchTerm, statusFilter, planFilter]);

  const totalPages =
    pageSize === "all"
      ? 1
      : Math.max(1, Math.ceil(filteredSubscriptions.length / pageSize));
  const paginatedSubscriptions =
    pageSize === "all"
      ? filteredSubscriptions
      : filteredSubscriptions.slice((page - 1) * pageSize, page * pageSize);

  const planFilterOptions = useMemo(() => {
    const map = new Map<string, string>();
    subscriptions.forEach((s) => {
      if (s.planCode) map.set(s.planCode, s.planName);
    });
    return Array.from(map.entries());
  }, [subscriptions]);

  if (!mounted) {
    return (
      <div className="p-6 flex items-center justify-center min-h-[300px]">
        <p className="text-muted-foreground animate-pulse font-medium">Loading subscriptions...</p>
      </div>
    );
  }

  if (!isSuperAdmin) {
    return (
      <div className="p-6">
        <Card className="max-w-lg mx-auto mt-10">
          <CardContent className="flex flex-col items-center gap-3 py-10 text-center">
            <ShieldAlert className="h-10 w-10 text-destructive" />
            <h2 className="text-lg font-semibold">Access Denied</h2>
            <p className="text-sm text-muted-foreground">
              This area is restricted to platform super administrators.
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  const subVariant = (status: string) => {
    switch (status) {
      case "active":
        return "default";
      case "trialing":
        return "secondary";
      case "demo":
        return "outline";
      case "expired":
      case "suspended":
      case "canceled":
        return "destructive";
      default:
        return "secondary";
    }
  };

  const paidSubs = subscriptions.filter(s => s.status === "active" && !s.isDemo);
  const monthlyRecurrentRevenue = paidSubs.reduce((acc, s) => acc + s.planPrice, 0);
  const trialSubs = subscriptions.filter(s => s.status === "trialing" && !s.isDemo);
  const expiredTrialSubs = subscriptions.filter(s => s.status === "expired" && !s.isDemo);
  const nonDemoSubs = subscriptions.filter(s => !s.isDemo);
  const demoSubs = subscriptions.filter(s => s.isDemo);

  return (
    <div className="p-6 space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Link href="/dashboard/saas/organizations">
            <Button variant="ghost" size="icon" className="rounded-full bg-white dark:bg-slate-900 border shadow-xs">
              <ArrowLeft className="h-4 w-4" />
            </Button>
          </Link>
          <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200/70 dark:border-blue-900/60 flex items-center justify-center shrink-0 shadow-xs">
            <FileText className="h-5 w-5 text-blue-500" />
          </div>
          <div>
            <h1 className="text-2xl sm:text-3xl lg:text-4xl font-bold text-gray-800 dark:text-white">Tenant Subscriptions</h1>
            <p className="text-gray-600 dark:text-gray-400 mt-1">Overview of all active and past tenant subscriptions.</p>
          </div>
        </div>
        <Button variant="outline" size="sm" onClick={loadSubscriptions}>
          <RefreshCw className={`h-4 w-4 mr-2 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </Button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Monthly Recurring Revenue (MRR)</CardTitle>
            <BadgePercent className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">${monthlyRecurrentRevenue.toLocaleString("en-US", { minimumFractionDigits: 2 })}</div>
            <p className="text-xs text-muted-foreground mt-1">
              From {paidSubs.length} active paid subscription{paidSubs.length === 1 ? "" : "s"}
            </p>
          </CardContent>
        </Card>

        <Card className={expiredTrialSubs.length > 0 ? "border-rose-300 dark:border-rose-800/70" : ""}>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Trial Accounts</CardTitle>
            <Clock className={`h-4 w-4 ${expiredTrialSubs.length > 0 ? "text-rose-500" : "text-muted-foreground"}`} />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{trialSubs.length}</div>
            <p className="text-xs text-muted-foreground mt-1 flex items-center gap-2">
              <span>Active 7-day trials</span>
              {expiredTrialSubs.length > 0 && (
                <button
                  type="button"
                  onClick={() => setStatusFilter("expired")}
                  className="font-semibold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                >
                  ({expiredTrialSubs.length} expired)
                </button>
              )}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Subscriptions</CardTitle>
            <Activity className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{nonDemoSubs.length}</div>
            <p className="text-xs text-muted-foreground mt-1">
              {demoSubs.length > 0 
                ? `Active client tenants (${demoSubs.length} demo account excluded)`
                : "All tenants on database"}
            </p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="pb-3 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <CardTitle className="text-lg">Subscription Register</CardTitle>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-full sm:w-60">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                placeholder="Search organization or plan..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-8 h-9 text-xs"
              />
            </div>
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="w-[140px] h-9 text-xs">
                <SelectValue placeholder="All Statuses" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Statuses</SelectItem>
                <SelectItem value="active">Active</SelectItem>
                <SelectItem value="trialing">Trialing</SelectItem>
                <SelectItem value="expired">Expired</SelectItem>
                <SelectItem value="suspended">Suspended</SelectItem>
                <SelectItem value="canceled">Canceled</SelectItem>
                <SelectItem value="inactive">Inactive</SelectItem>
                <SelectItem value="demo">Demo</SelectItem>
              </SelectContent>
            </Select>
            <Select value={planFilter} onValueChange={setPlanFilter}>
              <SelectTrigger className="w-[155px] h-9 text-xs">
                <SelectValue placeholder="All Plans" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Plans</SelectItem>
                {planFilterOptions.map(([code, name]) => (
                  <SelectItem key={code} value={code} className="capitalize">
                    {name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </CardHeader>
        <CardContent>
          <Table className="text-xs">
            <TableHeader className="bg-slate-50 dark:bg-zinc-950 border-b border-blue-100 dark:border-zinc-800 text-slate-600 dark:text-slate-300">
              <TableRow>
                <TableHead className="font-bold">Organization</TableHead>
                <TableHead className="font-bold">Current Plan</TableHead>
                <TableHead className="font-bold">Status</TableHead>
                <TableHead className="font-bold">Price</TableHead>
                <TableHead className="font-bold">Started On</TableHead>
                <TableHead className="font-bold">Next Renewal</TableHead>
                <TableHead className="text-right font-bold">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody className="text-xs text-slate-700 dark:text-slate-200">
              {paginatedSubscriptions.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="h-24 text-center text-muted-foreground">
                    {loading ? "Loading subscriptions..." : "No subscriptions match your filters."}
                  </TableCell>
                </TableRow>
              ) : (
                paginatedSubscriptions.map((sub) => (
                <TableRow
                  key={sub.id}
                  className={
                    sub.isDemo
                      ? "bg-slate-50/50 dark:bg-slate-900/20"
                      : sub.isExpired
                        ? "bg-rose-50/50 dark:bg-rose-950/15"
                        : ""
                  }
                >
                  <TableCell className="font-semibold">
                    <div className="flex items-center gap-2">
                      <span>{sub.orgName}</span>
                      {sub.isDemo && (
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-blue-100 dark:bg-blue-950/60 text-blue-800 dark:text-blue-300 border border-blue-200 dark:border-blue-900">
                          Demo Account
                        </span>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="capitalize">{sub.planName}</TableCell>
                  <TableCell>
                    {sub.isDemo ? (
                      <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-900">
                        Demo (No Sub)
                      </span>
                    ) : (
                      <Badge variant={subVariant(sub.status)} className="capitalize">
                        {sub.status}
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell className="font-medium">
                    {sub.isDemo ? (
                      <span className="text-muted-foreground text-xs font-medium">$0.00 <span className="text-[10px] text-gray-400">(Demo)</span></span>
                    ) : (
                      `$${sub.planPrice}`
                    )}
                  </TableCell>
                  <TableCell>{sub.startDate}</TableCell>
                  <TableCell>
                    {sub.isDemo ? (
                      <span className="text-xs text-muted-foreground">Perpetual (No Renewal)</span>
                    ) : sub.isExpired ? (
                      <span className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                        Ended {sub.nextRenewal}
                      </span>
                    ) : (
                      sub.nextRenewal
                    )}
                  </TableCell>
                  <TableCell className="text-right">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => openManageDialog(sub)}
                    >
                      {sub.isDemo ? "Demo Info" : "Manage"}
                    </Button>
                  </TableCell>
                </TableRow>
              ))
              )}
            </TableBody>
          </Table>
          <TablePagination
            page={page}
            totalPages={totalPages}
            total={filteredSubscriptions.length}
            pageSize={pageSize}
            onPageChange={setPage}
            onPageSizeChange={setPageSize}
            entityName="subscriptions"
          />
        </CardContent>
      </Card>

      {/* Manage Subscription / Demo Info Dialog */}
      <Dialog open={!!selectedSub} onOpenChange={(open) => !open && setSelectedSub(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {selectedSub?.isDemo ? (
                <>
                  <Info className="h-5 w-5 text-blue-600" />
                  Demo Workspace Info
                </>
              ) : (
                <>
                  <CreditCard className="h-5 w-5 text-indigo-600" />
                  Manage Subscription
                </>
              )}
            </DialogTitle>
            <DialogDescription>
              {selectedSub?.orgName}
            </DialogDescription>
          </DialogHeader>

          {selectedSub?.isDemo ? (
            <div className="space-y-3 py-2 text-sm text-muted-foreground">
              <p>
                <strong>{selectedSub.orgName}</strong> is an internal shared demo workspace. It is excluded from MRR and has no billing cycle or renewal date.
              </p>
              <DialogFooter>
                <Button variant="outline" onClick={() => setSelectedSub(null)}>
                  Close
                </Button>
              </DialogFooter>
            </div>
          ) : selectedSub ? (
            <div className="space-y-5 py-2">
              <div className="grid grid-cols-2 gap-3 rounded-lg border bg-muted/30 p-3 text-xs">
                <div>
                  <span className="text-muted-foreground block">Current Plan</span>
                  <span className="font-semibold capitalize">{selectedSub.planName}</span>
                </div>
                <div>
                  <span className="text-muted-foreground block">Subscription Status</span>
                  <span className="font-semibold capitalize">{selectedSub.status}</span>
                </div>
                <div>
                  <span className="text-muted-foreground block">Started On</span>
                  <span className="font-semibold">{selectedSub.startDate}</span>
                </div>
                <div>
                  <span className="text-muted-foreground block">Next Renewal</span>
                  <span className="font-semibold">{selectedSub.nextRenewal}</span>
                </div>
              </div>

              {/* Activate / Extend & Switch Plan */}
              <div className="space-y-3 rounded-lg border p-4">
                <div className="text-sm font-semibold flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  Activate / Extend Subscription
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label className="text-xs">Plan</Label>
                    <Select value={selectedPlanCode} onValueChange={setSelectedPlanCode}>
                      <SelectTrigger>
                        <SelectValue placeholder="Select plan" />
                      </SelectTrigger>
                      <SelectContent>
                        {plans.map((p) => (
                          <SelectItem key={p.code} value={p.code}>
                            {p.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">Duration</Label>
                    <Select value={extensionMonths} onValueChange={setExtensionMonths}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="1">1 Month</SelectItem>
                        <SelectItem value="3">3 Months</SelectItem>
                        <SelectItem value="6">6 Months</SelectItem>
                        <SelectItem value="12">12 Months</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <Button
                  type="button"
                  onClick={handleActivateOrExtend}
                  disabled={savingManage}
                  className="w-full bg-indigo-600 hover:bg-indigo-700 text-white"
                >
                  {savingManage ? "Updating..." : "Mark Paid & Activate / Extend"}
                </Button>
              </div>

              {/* Organization Status */}
              <div className="space-y-3 rounded-lg border p-4">
                <Label className="text-sm font-semibold block">Organization Access Status</Label>
                <div className="flex gap-2">
                  <Select value={selectedOrgStatus} onValueChange={setSelectedOrgStatus}>
                    <SelectTrigger className="flex-1">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="active">Active</SelectItem>
                      <SelectItem value="trial">Trial</SelectItem>
                      <SelectItem value="suspended">Suspended</SelectItem>
                    </SelectContent>
                  </Select>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleUpdateOrgStatus}
                    disabled={savingManage}
                  >
                    Save Status
                  </Button>
                </div>
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}

