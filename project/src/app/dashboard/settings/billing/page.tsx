"use client";

import { useEffect, useState, useCallback, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { 
  Wallet, Check, Zap, AlertTriangle,
  MoreVertical, Sparkles
} from "lucide-react";

import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { formatPlanPrice } from "@/lib/planPricing";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

type Usage = {
  shipmentsThisMonth: number;
  maxShipmentsPerMonth: number; // -1 = unlimited
  members: number;
  maxUsers: number; // -1 = unlimited
  branches?: number;
  maxBranches?: number;
};

type PlanInfo = {
  code: string;
  name: string;
  maxShipmentsPerMonth: number;
  maxUsers: number;
  features: Record<string, unknown>;
  subscriptionStatus: string | null;
  trialEndsAt: string | null;
};

type Plan = {
  id: number;
  code: string;
  name: string;
  priceMonthlyUsd: number;
  maxUsers: number;
  maxShipmentsPerMonth: number;
  features: Record<string, unknown>;
};

const MANAGE_ROLES = ["OWNER", "ADMIN"];

function CircularProgress({ used, max, label }: { used: number; max: number; label: string }) {
  const unlimited = max < 0;
  const pct = unlimited ? 0 : Math.min(100, Math.round((used / Math.max(1, max)) * 100));
  const radius = 19;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = unlimited ? 0 : circumference - (pct / 100) * circumference;

  return (
    <div className="flex flex-col items-center gap-0.5">
      <div className="relative w-12 h-12 flex items-center justify-center">
        <svg className="w-12 h-12 transform -rotate-90" viewBox="0 0 48 48">
          {/* Background circle */}
          <circle
            cx="24"
            cy="24"
            r={radius}
            className="stroke-slate-100 dark:stroke-slate-800 fill-none"
            strokeWidth="3.5"
          />
          {/* Progress circle */}
          <circle
            cx="24"
            cy="24"
            r={radius}
            className={`fill-none transition-all duration-500 ${pct >= 100 ? "stroke-rose-500" : pct > 80 ? "stroke-amber-500" : "stroke-indigo-600"}`}
            strokeWidth="3.5"
            strokeDasharray={circumference}
            strokeDashoffset={strokeDashoffset}
            strokeLinecap="round"
          />
        </svg>
        <span className="absolute text-[10px] font-extrabold text-slate-700 dark:text-slate-200">
          {unlimited ? "∞" : `${pct}%`}
        </span>
      </div>
      <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 text-center whitespace-nowrap leading-tight">
        {label}
      </span>
      <span className="text-[9px] text-slate-400 dark:text-slate-500 font-semibold leading-tight">
        {used} / {unlimited ? "∞" : max}
      </span>
    </div>
  );
}

const getChecklistForPlan = (plan: any): string[] => {
  if (plan.features && Array.isArray(plan.features.featuresList) && plan.features.featuresList.length > 0) {
    return plan.features.featuresList;
  }
  const code = plan.code;
  switch (code) {
    case "starter":
      return ["100 shipments/month", "1 user limit", "1 branch limit", "All core features", "Excludes Remote Area & Finances"];
    case "growth":
      return ["300 shipments/month", "5 users limit", "3 branches limit", "Remote Area Lookup included", "Excludes Finances"];
    case "pro":
      return ["500 shipments/month", "10 users limit", "5 branches limit", "Remote Area Lookup included", "Finances & Reports included", "All features enabled"];
    case "pro-plus":
    case "pro+":
      return ["Unlimited shipments", "Unlimited users", "Unlimited branches", "Remote Area Lookup included", "Finances & Reports included", "Dedicated Support", "All features enabled"];
    default:
      return [];
  }
};

function BillingPageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [usage, setUsage] = useState<Usage | null>(null);
  const [plan, setPlan] = useState<PlanInfo | null>(null);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [role, setRole] = useState("");
  const [loading, setLoading] = useState(true);
  const [billingPeriod, setBillingPeriod] = useState<"monthly" | "yearly">("monthly");

  const canManage = MANAGE_ROLES.includes(role);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [usageRes, plansRes] = await Promise.all([
        fetch("/api/org/usage"),
        fetch("/api/plans"),
      ]);
      const usageData = await usageRes.json();
      const plansData = await plansRes.json();
      if (!usageRes.ok) throw new Error(usageData.error || "Failed to load usage");
      setUsage(usageData.usage);
      setPlan(usageData.plan);
      setRole(usageData.role || "");
      if (plansRes.ok) {
        const filteredPlans = (plansData.plans ?? []).filter((p: any) => p.code !== "trial" && p.code !== "free");
        setPlans(filteredPlans);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load billing");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const status = searchParams.get("checkout");
    const tracker = searchParams.get("tracker") || searchParams.get("beacon");
    const sig = searchParams.get("sig") || searchParams.get("signature");
    if (status === "success") {
      if (tracker && sig) {
        fetch(
          `/api/signup/checkout/verify?tracker=${encodeURIComponent(tracker)}&sig=${encodeURIComponent(sig)}`
        )
          .then((res) => res.json())
          .then((data) => {
            if (data.success) {
              toast.success("Payment successful — your plan has been activated.");
            } else {
              toast.error(data.message || "Could not verify payment session.");
            }
            load();
          })
          .catch(() => {
            toast.error("Failed to verify payment session.");
          });
      } else {
        toast.success("Payment submitted — refreshing billing status.");
        load();
      }
    }
    if (status === "cancelled") toast("Checkout cancelled.");
  }, [searchParams, load]);

  const upgrade = (planCode: string, period?: "monthly" | "yearly") => {
    const cycle = period || billingPeriod;
    router.push(
      `/dashboard/settings/billing/checkout?plan=${encodeURIComponent(planCode)}&cycle=${cycle}`
    );
  };

  if (loading) return <div className="p-6 text-muted-foreground">Loading…</div>;

  const subStatus = plan?.subscriptionStatus ?? null;
  const trialEnds = plan?.trialEndsAt ? new Date(plan.trialEndsAt) : null;
  const trialExpired = subStatus === "trialing" && trialEnds && trialEnds.getTime() < Date.now();
  const inactive = subStatus === "past_due" || subStatus === "canceled";

  // Quick helper to format prices with custom currency and cycle
  const getPlanPriceLabel = (p: any, cycle?: string) => {
    const currency = (p.features as any)?.currency || "PKR";
    const basePrice = p.priceMonthlyUsd || 0;
    const discountPercent = (p.features as any)?.yearlyDiscountPercent !== undefined 
      ? parseFloat((p.features as any).yearlyDiscountPercent) 
      : 15;

    if (cycle === "yearly") {
      const annualPrice = basePrice * 12 * (1 - (discountPercent / 100));
      const monthlyEquivalent = basePrice * (1 - (discountPercent / 100));

      let formattedAnnual = "";
      let formattedEquivalent = "";

      if (currency === "USD") {
        formattedAnnual = `$${annualPrice.toFixed(1)}`;
        formattedEquivalent = `$${monthlyEquivalent.toFixed(2)}`;
      } else if (currency === "EUR") {
        formattedAnnual = `€${annualPrice.toFixed(1)}`;
        formattedEquivalent = `€${monthlyEquivalent.toFixed(2)}`;
      } else if (currency === "GBP") {
        formattedAnnual = `£${annualPrice.toFixed(1)}`;
        formattedEquivalent = `£${monthlyEquivalent.toFixed(2)}`;
      } else {
        formattedAnnual = `${currency} ${Math.round(annualPrice).toLocaleString()}`;
        formattedEquivalent = `${currency} ${Math.round(monthlyEquivalent).toLocaleString()}`;
      }

      return `${formattedEquivalent} / month (${formattedAnnual} / year)`;
    } else {
      let formattedPrice = "";
      if (currency === "USD") formattedPrice = `$${basePrice.toFixed(2)}`;
      else if (currency === "EUR") formattedPrice = `€${basePrice.toFixed(2)}`;
      else if (currency === "GBP") formattedPrice = `£${basePrice.toFixed(2)}`;
      else formattedPrice = `${currency} ${basePrice.toLocaleString()}`;

      return `${formattedPrice} / month`;
    }
  };

  return (
    <div className="px-3 sm:px-4 py-2 sm:py-3 space-y-2.5 w-full xl:min-h-[calc(100dvh-4.5rem)] flex flex-col transition-all duration-300 ease-in-out">
      {/* Header section with top-right current plan circular indicators */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5 w-full transition-all duration-300 ease-in-out">
        <div className="space-y-0.5 shrink-0">
          <div className="flex items-center gap-2">
            <div className="p-1.5 bg-indigo-50 dark:bg-indigo-950/30 rounded-lg text-indigo-600 dark:text-indigo-400">
              <Wallet className="h-5 w-5" />
            </div>
            <h1 className="text-xl sm:text-2xl font-black tracking-tight text-slate-900 dark:text-white leading-tight">
              Plan & Billing
            </h1>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 pl-0.5">
            Monitor organization limits and manage your subscription tier.
          </p>
        </div>

        {/* Top-right Current Plan & Limits card */}
        {usage && (
          <Card className="border-slate-200 dark:border-slate-800 bg-white/50 dark:bg-slate-900/50 backdrop-blur-sm shadow-sm rounded-2xl px-3.5 py-2 flex flex-row items-center gap-4 transition-all duration-300 ease-in-out md:ml-auto shrink-0 w-full md:w-auto">
            <div className="flex items-center gap-3">
              <CircularProgress
                label="Shipments"
                used={usage.shipmentsThisMonth}
                max={subStatus === "trialing" ? -1 : usage.maxShipmentsPerMonth}
              />
              <CircularProgress
                label="Members"
                used={usage.members}
                max={subStatus === "trialing" ? -1 : usage.maxUsers}
              />
              <CircularProgress
                label="Branches"
                used={usage.branches || 0}
                max={subStatus === "trialing" ? -1 : (usage.maxBranches || 0)}
              />
            </div>
            <div className="h-10 w-px bg-slate-200 dark:bg-slate-800" />
            <div className="flex flex-col justify-center">
              <p className="text-[9px] font-extrabold text-slate-400 uppercase tracking-wider leading-none">Current Plan</p>
              <p className="text-sm font-black text-slate-800 dark:text-white capitalize mt-0.5 leading-tight">
                {subStatus === "trialing" ? "Free Trial" : plan?.name ?? "—"}
              </p>
              {subStatus && (
                <Badge className="mt-1 text-[9px] font-bold px-2 py-0 rounded-full bg-indigo-50 text-indigo-700 dark:bg-indigo-950/20 dark:text-indigo-400 border border-indigo-100 w-max leading-4">
                  {subStatus === "trialing" ? "trial" : subStatus}
                </Badge>
              )}
            </div>
          </Card>
        )}
      </div>
      <hr className="border-slate-200/60 dark:border-slate-800/40" />

      {(trialExpired || inactive) && (
        <Card className="border-rose-200 dark:border-rose-900/30 bg-rose-50/40 dark:bg-rose-950/10 rounded-xl overflow-hidden shadow-sm py-0 gap-0">
          <CardContent className="flex items-center gap-2 py-2 px-3">
            <AlertTriangle className="h-4 w-4 text-rose-500 shrink-0" />
            <p className="text-xs font-medium text-rose-800 dark:text-rose-300">
              {inactive
                ? "Your subscription is inactive. Choose a plan below to restore full access."
                : "Your free trial has ended. Choose a plan below to keep creating shipments."}
            </p>
          </CardContent>
        </Card>
      )}

      {/* Upgrade Tiers Header & Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-white leading-tight">Upgrade Tiers</h2>
          {!canManage ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Only organization owners and administrators can change subscription plans.
            </p>
          ) : (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Choose a subscription tier that fits your shipping operations.
            </p>
          )}
        </div>

        {/* Tab-style interval toggle */}
        <div className="flex items-center bg-slate-100 dark:bg-slate-800/80 p-1 rounded-xl self-start sm:self-auto border border-slate-200/20">
          <button
            type="button"
            onClick={() => setBillingPeriod("monthly")}
            className={`px-4 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              billingPeriod === "monthly"
                ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm"
                : "text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
            }`}
          >
            Monthly
          </button>
          <button
            type="button"
            onClick={() => setBillingPeriod("yearly")}
            className={`px-4 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
              billingPeriod === "yearly"
                ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm"
                : "text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
            }`}
          >
            Yearly
            <span className="text-[9px] text-green-600 dark:text-green-400 font-extrabold bg-green-50 dark:bg-green-950/20 px-1 py-0.5 rounded">
              Save 15%
            </span>
          </button>
        </div>
      </div>

      <div className="pt-2 flex-1 flex flex-col">
        <div className="flex flex-wrap xl:flex-nowrap justify-center items-stretch gap-3 w-full flex-1 transition-all duration-300 ease-in-out">
          {plans.map((p) => {
            const isCurrent = plan?.code === p.code;
            const isGrowth = p.code === "growth";
            const description = (p.features as any)?.description || "";

            const discountPercent = (p.features as any)?.yearlyDiscountPercent !== undefined 
              ? parseFloat((p.features as any).yearlyDiscountPercent) 
              : 15;

            const currency = (p.features as any)?.currency || "PKR";
            const baseMonthlyPrice = p.priceMonthlyUsd;
            const yearlyDiscountedMonthlyPrice = baseMonthlyPrice * (1 - (discountPercent / 100));
            const activePrice = billingPeriod === "yearly" ? yearlyDiscountedMonthlyPrice : baseMonthlyPrice;

            let formattedPrice = "";
            if (currency === "USD") formattedPrice = `$${activePrice.toFixed(2)}`;
            else if (currency === "EUR") formattedPrice = `€${activePrice.toFixed(2)}`;
            else if (currency === "GBP") formattedPrice = `£${activePrice.toFixed(2)}`;
            else formattedPrice = `${currency} ${Math.round(activePrice).toLocaleString()}`;

            const calculatedAnnualPrice = p.priceMonthlyUsd * 12 * (1 - (discountPercent / 100));
            let formattedAnnualPrice = "";
            if (currency === "USD") formattedAnnualPrice = `$${calculatedAnnualPrice.toFixed(1)}`;
            else if (currency === "EUR") formattedAnnualPrice = `€${calculatedAnnualPrice.toFixed(1)}`;
            else if (currency === "GBP") formattedAnnualPrice = `£${calculatedAnnualPrice.toFixed(1)}`;
            else formattedAnnualPrice = `${currency} ${Math.round(calculatedAnnualPrice).toLocaleString()}`;

            return (
              <Card 
                key={p.id} 
                className={`relative flex flex-col justify-between p-4 sm:p-5 gap-0 transition-all duration-300 w-full sm:w-[calc(50%-0.5rem)] lg:flex-1 min-w-0 rounded-2xl ${
                  isCurrent 
                    ? "border-2 border-indigo-600 dark:border-indigo-500 shadow-xl bg-slate-50/50 dark:bg-slate-955/45 backdrop-blur-md" 
                    : isGrowth 
                      ? "border border-indigo-500/50 dark:border-indigo-500/30 shadow-[0_10px_30px_rgba(0,0,0,0.04)] bg-slate-50/50 dark:bg-slate-955/45 backdrop-blur-md" 
                      : "border border-slate-200 dark:border-slate-800 shadow-[0_10px_30px_rgba(0,0,0,0.04)] bg-slate-50/50 dark:bg-slate-955/45 backdrop-blur-md hover:border-indigo-500/50 dark:hover:border-indigo-500/30 hover:shadow-[0_15px_35px_rgba(99,102,241,0.08)]"
                }`}
              >
                {isGrowth && (
                  <div className="absolute top-0 left-1/2 -translate-x-1/2 -translate-y-1/2 bg-gradient-to-r from-indigo-500 to-purple-600 text-white text-[9px] font-bold px-2.5 py-0.5 rounded-full uppercase flex items-center gap-1 shadow-md shadow-indigo-500/10">
                    <Sparkles className="w-2.5 h-2.5 fill-white" /> Popular
                  </div>
                )}

                <div className="space-y-1.5 flex-1 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="font-extrabold text-sm sm:text-base text-gray-900 dark:text-white capitalize leading-tight">{p.name}</span>
                        {isCurrent && (
                          <Badge className="bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-950/20 dark:text-emerald-400 rounded-full font-bold text-[9px] border border-emerald-100 uppercase tracking-wider px-1.5 py-0 animate-pulse">
                            Active
                          </Badge>
                        )}
                      </div>
                      <button type="button" className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-250 cursor-pointer">
                        <MoreVertical className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    {description && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug line-clamp-2">{description}</p>
                    )}
                  </div>

                  <div className="pt-0.5">
                    <div className="flex items-baseline gap-0.5">
                      <span className="text-2xl font-extrabold text-slate-900 dark:text-white leading-tight">
                        {formattedPrice}
                      </span>
                      <span className="text-[11px] text-muted-foreground font-semibold">/month</span>
                    </div>
                    {billingPeriod === "yearly" ? (
                      <p className="text-[10px] text-green-650 dark:text-green-400 font-bold leading-tight">
                        Billed annually as {formattedAnnualPrice}
                      </p>
                    ) : (
                      <p className="text-[10px] text-slate-400 dark:text-slate-500 font-semibold flex items-center justify-start flex-wrap gap-1 leading-tight">
                        <span>{formattedAnnualPrice}/year</span>
                        <span className="text-green-650 dark:text-green-400 font-bold ml-0.5">(save {discountPercent}%)</span>
                      </p>
                    )}
                  </div>

                  <hr className="border-slate-100 dark:border-slate-800/50" />

                  <ul className="space-y-2 text-xs text-slate-600 dark:text-slate-400 flex-1 py-1.5 leading-snug">
                    {getChecklistForPlan(p).map((item, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <Check className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>

                  <Button
                    className={`w-full mt-auto h-10 py-0 text-xs sm:text-sm rounded-xl font-bold cursor-pointer transition-all ${
                      isCurrent
                        ? "bg-slate-100 hover:bg-slate-100 text-slate-400 dark:bg-slate-800 dark:text-slate-500 cursor-not-allowed border border-slate-205 dark:border-slate-700"
                        : isGrowth
                          ? "bg-indigo-600 hover:bg-indigo-700 text-white shadow-md shadow-indigo-500/10"
                          : "bg-slate-950 hover:bg-slate-800 text-white dark:bg-slate-100 dark:text-slate-950 dark:hover:bg-slate-200 shadow-md"
                    }`}
                    disabled={!canManage || isCurrent}
                    onClick={() => upgrade(p.code, billingPeriod)}
                  >
                    <Zap className="h-4 w-4 shrink-0 mr-1.5" />
                    {isCurrent ? "Current Plan" : "Upgrade Plan"}
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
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
