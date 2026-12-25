"use client";

import { useState } from "react";
import Link from "next/link";
import { Clock, Edit2, Layers, MoreVertical, Plus, ToggleLeft, ToggleRight, Trash2, Users } from "lucide-react";
import { toast } from "sonner";
import { DashboardLoading, PageHeader, SuperAdminGuard } from "@/components/dashboard";
import { PlanForm } from "@/components/dashboard/saas/PlanForm";
import { SaasIconBadge, computePlanAnnualSummary, formatPlanPrice, saasJsonRequest, type SaasPlan } from "@/components/dashboard/saas/useSaasOrgs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useApiQuery } from "@/hooks";

const EMPTY_PLANS: SaasPlan[] = [];

function SaasPlansContent() {
  const { data, loading, refreshing, refetch } = useApiQuery<SaasPlan[], { plans?: SaasPlan[] }>(
    "/api/plans", undefined, { initialData: EMPTY_PLANS, select: (r) => r.plans ?? [], toastError: "Failed to load plans" }
  );
  const plans = data ?? EMPTY_PLANS;
  const [editingPlan, setEditingPlan] = useState<SaasPlan | null>(null);

  const toggleActive = async (plan: SaasPlan) => {
    const features = plan.features ?? {};
    const nextActive = features.isActive === false;
    const ok = await saasJsonRequest(`/api/plans/${plan.id}`, "PUT", { features: { ...features, isActive: nextActive } }, "Failed to toggle status");
    if (ok) { toast.success(`Plan is now ${nextActive ? "active" : "inactive"}`); void refetch(); }
  };

  const deletePlan = async (plan: SaasPlan) => {
    if (!window.confirm(`Are you sure you want to delete the plan "${plan.name}"?`)) return;
    const ok = await saasJsonRequest(`/api/plans/${plan.id}`, "DELETE", undefined, "Failed to delete plan.");
    if (ok) { toast.success(`Plan "${plan.name}" has been deleted successfully.`); void refetch(); }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Plans" description="Manage subscription plans available to organizations."
        backHref="/dashboard/saas/organizations" icon={<SaasIconBadge tone="indigo"><Layers className="h-5 w-5" /></SaasIconBadge>}
        onRefresh={() => void refetch()} refreshing={refreshing}
        actions={
          <Button asChild size="sm" className="bg-indigo-600 hover:bg-indigo-700 text-white gap-1.5">
            <Link href="/dashboard/saas/plans/create"><Plus className="h-4 w-4" />Create</Link>
          </Button>
        }
      />

      {loading && plans.length === 0 ? (
        <DashboardLoading variant="cards" cards={4} className="p-0" />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {plans.map((plan) => {
            const features = plan.features ?? {};
            const isActive = features.isActive !== false;
            const trialDays = features.trialDays ?? 7;
            const { currency, discountPercent, annualPrice } = computePlanAnnualSummary(plan);
            const maxBranches = features.maxBranches ?? (plan.code === "starter" ? 1 : plan.code === "growth" ? 3 : 5);
            const toggles: Array<[string, boolean]> = [
              ["Finance Module:", Boolean(features.accounts)],
              ["Bulk Actions:", Boolean(features.bulkUpload)],
              ["Remote Area Lookup:", Boolean(features.map)],
              ["Activity Audit Logs:", Boolean(features.activityLogs)],
            ];

            return (
              <Card key={plan.id} className={`rounded-2xl overflow-hidden flex flex-col justify-between transition-all hover:shadow-md ${!isActive ? "opacity-75" : ""}`}>
                <div className="p-6 space-y-4">
                  <div className="flex justify-between items-start gap-2">
                    <div>
                      <h3 className="text-lg font-bold capitalize">{plan.name}</h3>
                      <code className="text-xs text-muted-foreground block mt-0.5">{plan.code}</code>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Badge variant={isActive ? "default" : "secondary"} className={isActive ? "bg-emerald-50 dark:bg-emerald-950/20 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-900/40" : ""}>
                        {isActive ? "Active" : "Inactive"}
                      </Badge>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground rounded-full"><MoreVertical className="h-4 w-4" /></Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-36">
                          <DropdownMenuItem onClick={() => setEditingPlan(plan)} className="cursor-pointer gap-2"><Edit2 className="h-3.5 w-3.5" />Edit</DropdownMenuItem>
                          <DropdownMenuItem onClick={() => void toggleActive(plan)} className="cursor-pointer gap-2">
                            {isActive ? <><ToggleLeft className="h-3.5 w-3.5 text-slate-500" />Deactivate</> : <><ToggleRight className="h-3.5 w-3.5 text-emerald-500" />Activate</>}
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={() => void deletePlan(plan)} className="cursor-pointer gap-2 text-destructive focus:text-destructive"><Trash2 className="h-3.5 w-3.5" />Delete</DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  </div>

                  <div className="pt-1">
                    <div className="flex items-baseline gap-1">
                      <span className="text-3xl font-bold">{formatPlanPrice(plan.priceMonthlyUsd, currency)}</span>
                      <span className="text-xs text-muted-foreground">/monthly</span>
                    </div>
                    <span className="text-xs text-muted-foreground block mt-1">{formatPlanPrice(annualPrice, currency)}/annual ({discountPercent}% off)</span>
                  </div>

                  <hr className="border-slate-100 dark:border-zinc-800" />

                  <div className="space-y-2 text-xs text-muted-foreground">
                    <div className="flex justify-between"><span>Max Users/Staff:</span><span className="font-semibold text-foreground">{plan.maxUsers}</span></div>
                    <div className="flex justify-between"><span>Max Shipments/mo:</span><span className="font-semibold text-foreground">{plan.maxShipmentsPerMonth.toLocaleString()}</span></div>
                    <div className="flex justify-between"><span>Max Branches limit:</span><span className="font-semibold text-foreground">{maxBranches}</span></div>
                    {toggles.map(([label, enabled]) => (
                      <div key={label} className="flex justify-between">
                        <span>{label}</span>
                        <span className={`font-semibold ${enabled ? "text-indigo-600 dark:text-indigo-400" : "text-slate-400"}`}>{enabled ? "Enabled" : "Disabled"}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="bg-slate-50 dark:bg-zinc-900/60 border-t px-6 py-3.5 flex items-center justify-between text-xs text-muted-foreground">
                  <span className="inline-flex items-center gap-1.5 font-medium"><Users className="h-3.5 w-3.5" />{plan._count?.subscriptions ?? 0} Subscriptions</span>
                  {trialDays > 0 && (
                    <span className="inline-flex items-center gap-1 font-medium bg-indigo-50/60 dark:bg-indigo-950/30 text-indigo-700 dark:text-indigo-400 px-2 py-0.5 rounded">
                      <Clock className="h-3 w-3" />{trialDays}d Free Trial
                    </span>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <Dialog open={Boolean(editingPlan)} onOpenChange={(o) => !o && setEditingPlan(null)}>
        <DialogContent className="max-w-lg w-full max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Edit subscription plan</DialogTitle>
            <DialogDescription>Configure properties, operational limits, and granular modules for <strong>{editingPlan?.name}</strong>.</DialogDescription>
          </DialogHeader>
          {editingPlan && (
            <PlanForm key={`edit-plan-${editingPlan.id}`} mode="edit" plan={editingPlan} onCancel={() => setEditingPlan(null)} onSuccess={() => { setEditingPlan(null); void refetch(); }} />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default function SaasPlansPage() {
  return <SuperAdminGuard><SaasPlansContent /></SuperAdminGuard>;
}
