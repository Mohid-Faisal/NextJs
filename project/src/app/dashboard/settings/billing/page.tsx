"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { AlertTriangle, Check, Sparkles, Wallet, Zap } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { SegmentedToggle } from "@/components/dashboard/settings";
import { formatPlanPrice } from "@/lib/planPricing";

interface Usage { shipmentsThisMonth: number; maxShipmentsPerMonth: number; members: number; maxUsers: number; branches?: number; maxBranches?: number }
interface PlanInfo { code: string; name: string; maxShipmentsPerMonth: number; maxUsers: number; features: Record<string, unknown>; subscriptionStatus: string | null; trialEndsAt: string | null }
interface Plan { id: number; code: string; name: string; priceMonthlyUsd: number; maxUsers: number; maxShipmentsPerMonth: number; features: Record<string, unknown> }

const MANAGE_ROLES = ["OWNER", "ADMIN"];
const PRO_PLUS = ["Unlimited shipments", "Unlimited users", "Unlimited branches", "Remote Area Lookup included", "Finances & Reports included", "Dedicated Support", "All features enabled"];
const FALLBACK_CHECKLISTS: Record<string, string[]> = {
  starter: ["100 shipments/month", "1 user limit", "1 branch limit", "All core features", "Excludes Remote Area & Finances"],
  growth: ["300 shipments/month", "5 users limit", "3 branches limit", "Remote Area Lookup included", "Excludes Finances"],
  pro: ["500 shipments/month", "10 users limit", "5 branches limit", "Remote Area Lookup included", "Finances & Reports included", "All features enabled"],
  "pro-plus": PRO_PLUS,
  "pro+": PRO_PLUS,
};

function getChecklist(plan: Plan): string[] {
  const list = plan.features?.featuresList;
  return Array.isArray(list) && list.length > 0 ? list.map(String) : (FALLBACK_CHECKLISTS[plan.code] ?? []);
}

function CircularProgress({ used, max, label }: { used: number; max: number; label: string }) {
  const unlimited = max < 0;
  const pct = unlimited ? 0 : Math.min(100, Math.round((used / Math.max(1, max)) * 100));
  const c = 2 * Math.PI * 19;
  const stroke = pct >= 100 ? "stroke-rose-500" : pct > 80 ? "stroke-amber-500" : "stroke-indigo-600";
  return (
    <div className="flex flex-col items-center gap-0.5">
      <div className="relative w-12 h-12 flex items-center justify-center">
        <svg className="w-12 h-12 -rotate-90" viewBox="0 0 48 48">
          <circle cx="24" cy="24" r={19} className="stroke-slate-100 dark:stroke-slate-800 fill-none" strokeWidth="3.5" />
          <circle cx="24" cy="24" r={19} className={`fill-none transition-all duration-500 ${stroke}`} strokeWidth="3.5" strokeDasharray={c} strokeDashoffset={unlimited ? 0 : c - (pct / 100) * c} strokeLinecap="round" />
        </svg>
        <span className="absolute text-[10px] font-extrabold">{unlimited ? "∞" : `${pct}%`}</span>
      </div>
      <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 whitespace-nowrap leading-tight">{label}</span>
      <span className="text-[9px] text-slate-400 font-semibold leading-tight">{used} / {unlimited ? "∞" : max}</span>
    </div>
  );
}

function BillingPageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [usage, setUsage] = useState<Usage | null>(null);
  const [plan, setPlan] = useState<PlanInfo | null>(null);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [role, setRole] = useState("");
  const [loading, setLoading] = useState(true);
  const [billingPeriod, setBillingPeriod] = useState<"monthly" | "yearly">("monthly");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [uRes, pRes] = await Promise.all([fetch("/api/org/usage"), fetch("/api/plans")]);
      const [uData, pData] = await Promise.all([uRes.json(), pRes.json()]);
      if (!uRes.ok) throw new Error(uData.error || "Failed to load usage");
      setUsage(uData.usage);
      setPlan(uData.plan);
      setRole(uData.role || "");
      if (pRes.ok) setPlans(((pData.plans ?? []) as Plan[]).filter((p) => p.code !== "trial" && p.code !== "free"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load billing");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    const status = searchParams.get("checkout");
    const tracker = searchParams.get("tracker") || searchParams.get("beacon");
    const sig = searchParams.get("sig") || searchParams.get("signature");
    if (status === "success") {
      if (tracker && sig) {
        void fetch(`/api/signup/checkout/verify?tracker=${encodeURIComponent(tracker)}&sig=${encodeURIComponent(sig)}`)
          .then((r) => r.json())
          .then((d) => {
            if (d.success) toast.success("Payment successful — your plan has been activated.");
            else toast.error(d.message || "Could not verify payment session.");
            void load();
          })
          .catch(() => toast.error("Failed to verify payment session."));
      } else {
        toast.success("Payment submitted — refreshing billing status.");
        void load();
      }
    }
    if (status === "cancelled") toast("Checkout cancelled.");
  }, [searchParams, load]);

  if (loading) return <div className="p-6 text-muted-foreground">Loading…</div>;

  const canManage = MANAGE_ROLES.includes(role);
  const subStatus = plan?.subscriptionStatus ?? null;
  const trialExpired = subStatus === "trialing" && Boolean(plan?.trialEndsAt && new Date(plan.trialEndsAt).getTime() < Date.now());
  const inactive = subStatus === "past_due" || subStatus === "canceled";

  return (
    <div className="px-3 sm:px-4 py-2 sm:py-3 space-y-3 w-full xl:min-h-[calc(100dvh-4.5rem)] flex flex-col">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5">
        <div className="space-y-0.5 shrink-0">
          <div className="flex items-center gap-2">
            <div className="p-1.5 bg-indigo-50 dark:bg-indigo-950/30 rounded-lg text-indigo-600"><Wallet className="h-5 w-5" /></div>
            <h1 className="text-2xl sm:text-3xl lg:text-4xl font-bold text-gray-800 dark:text-white leading-tight">Plan &amp; Billing</h1>
          </div>
          <p className="text-xs text-muted-foreground pl-0.5">Monitor organization limits and manage your subscription tier.</p>
        </div>

        {usage && (
          <Card className="bg-white/50 dark:bg-slate-900/50 backdrop-blur-sm shadow-sm rounded-2xl px-3.5 py-2 flex flex-row items-center gap-4 md:ml-auto shrink-0 w-full md:w-auto">
            <div className="flex items-center gap-3">
              <CircularProgress label="Shipments" used={usage.shipmentsThisMonth} max={subStatus === "trialing" ? -1 : usage.maxShipmentsPerMonth} />
              <CircularProgress label="Members" used={usage.members} max={subStatus === "trialing" ? -1 : usage.maxUsers} />
              <CircularProgress label="Branches" used={usage.branches || 0} max={subStatus === "trialing" ? -1 : usage.maxBranches || 0} />
            </div>
            <div className="h-10 w-px bg-slate-200 dark:bg-slate-800" />
            <div className="flex flex-col">
              <p className="text-[9px] font-extrabold text-slate-400 uppercase tracking-wider">Current Plan</p>
              <p className="text-sm font-black capitalize mt-0.5">{subStatus === "trialing" ? "Free Trial" : plan?.name ?? "—"}</p>
              {subStatus && <Badge className="mt-1 text-[9px] font-bold px-2 py-0 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-100 w-max">{subStatus === "trialing" ? "trial" : subStatus}</Badge>}
            </div>
          </Card>
        )}
      </div>

      <hr className="border-slate-200/60 dark:border-slate-800/40" />

      {(trialExpired || inactive) && (
        <Card className="border-rose-200 bg-rose-50/40 dark:bg-rose-950/10 rounded-xl py-0 gap-0">
          <CardContent className="flex items-center gap-2 py-2 px-3">
            <AlertTriangle className="h-4 w-4 text-rose-500 shrink-0" />
            <p className="text-xs font-medium text-rose-800 dark:text-rose-300">
              {inactive ? "Your subscription is inactive. Choose a plan below to restore full access." : "Your free trial has ended. Choose a plan below to keep creating shipments."}
            </p>
          </CardContent>
        </Card>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-bold">Upgrade Tiers</h2>
          <p className="text-xs text-muted-foreground">
            {canManage ? "Choose a subscription tier that fits your shipping operations." : "Only organization owners and administrators can change subscription plans."}
          </p>
        </div>
        <SegmentedToggle
          value={billingPeriod}
          onChange={setBillingPeriod}
          activeClassName="bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm"
          options={[
            { id: "monthly", label: "Monthly" },
            { id: "yearly", label: <span className="inline-flex items-center gap-1.5">Yearly <span className="text-[9px] text-green-600 font-extrabold bg-green-50 dark:bg-green-950/30 px-1 rounded">Save 15%</span></span> },
          ]}
        />
      </div>

      <div className="pt-2 flex flex-wrap xl:flex-nowrap justify-center items-stretch gap-3 w-full flex-1">
        {plans.map((p) => {
          const isCurrent = plan?.code === p.code;
          const isGrowth = p.code === "growth";
          const f = p.features || {};
          const desc = typeof f.description === "string" ? f.description : "";
          const disc = f.yearlyDiscountPercent !== undefined && Number.isFinite(Number(f.yearlyDiscountPercent)) ? Number(f.yearlyDiscountPercent) : 15;
          const currency = typeof f.currency === "string" ? f.currency : "PKR";
          const activePrice = billingPeriod === "yearly" ? p.priceMonthlyUsd * (1 - disc / 100) : p.priceMonthlyUsd;
          const annualTotal = p.priceMonthlyUsd * 12 * (1 - disc / 100);

          return (
            <Card key={p.id} className={`relative flex flex-col justify-between p-4 sm:p-5 gap-0 w-full sm:w-[calc(50%-0.5rem)] lg:flex-1 min-w-0 rounded-2xl bg-slate-50/50 dark:bg-slate-900/50 ${isCurrent ? "border-2 border-indigo-600 shadow-xl" : isGrowth ? "border border-indigo-500/50 shadow-md" : "border hover:border-indigo-500/50 hover:shadow-lg"}`}>
              {isGrowth && (
                <div className="absolute top-0 left-1/2 -translate-x-1/2 -translate-y-1/2 bg-gradient-to-r from-indigo-500 to-purple-600 text-white text-[9px] font-bold px-2.5 py-0.5 rounded-full uppercase flex items-center gap-1 shadow-md">
                  <Sparkles className="w-2.5 h-2.5 fill-white" /> Popular
                </div>
              )}
              <div className="space-y-2 flex-1 flex flex-col">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-extrabold text-sm sm:text-base capitalize">{p.name}</span>
                    {isCurrent && <Badge className="bg-emerald-50 text-emerald-700 rounded-full font-bold text-[9px] border border-emerald-100 uppercase">Active</Badge>}
                  </div>
                  {desc && <p className="text-[11px] text-muted-foreground mt-0.5 line-clamp-2">{desc}</p>}
                </div>
                <div>
                  <div className="flex items-baseline gap-0.5">
                    <span className="text-2xl font-extrabold">{formatPlanPrice(activePrice, currency)}</span>
                    <span className="text-[11px] text-muted-foreground font-semibold">/month</span>
                  </div>
                  {billingPeriod === "yearly" ? (
                    <p className="text-[10px] text-emerald-600 font-bold">Billed annually as {formatPlanPrice(annualTotal, currency)}</p>
                  ) : (
                    <p className="text-[10px] text-slate-400 font-semibold">{formatPlanPrice(annualTotal, currency)}/year <span className="text-emerald-600 font-bold">(save {disc}%)</span></p>
                  )}
                </div>
                <hr className="border-slate-100 dark:border-slate-800/50" />
                <ul className="space-y-2 text-xs text-muted-foreground flex-1 py-1.5">
                  {getChecklist(p).map((item, i) => (
                    <li key={i} className="flex items-start gap-2"><Check className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" /><span>{item}</span></li>
                  ))}
                </ul>
                <Button
                  className={`w-full mt-auto h-10 text-xs sm:text-sm rounded-xl font-bold ${isCurrent ? "bg-slate-100 text-slate-400 dark:bg-slate-800 cursor-not-allowed" : isGrowth ? "bg-indigo-600 hover:bg-indigo-700 text-white" : "bg-slate-950 hover:bg-slate-800 text-white dark:bg-slate-100 dark:text-slate-950"}`}
                  disabled={!canManage || isCurrent}
                  onClick={() => router.push(`/dashboard/settings/billing/checkout?plan=${encodeURIComponent(p.code)}&cycle=${billingPeriod}`)}
                >
                  <Zap className="h-4 w-4 shrink-0 mr-1.5" />{isCurrent ? "Current Plan" : "Upgrade Plan"}
                </Button>
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
}

export default function BillingPage() {
  return (
    <Suspense fallback={<div className="p-6 text-muted-foreground">Loading…</div>}>
      <BillingPageInner />
    </Suspense>
  );
}
