"use client";

import { Suspense, useCallback, useEffect, useReducer, useRef, type ChangeEvent, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { AlertCircle, ArrowLeft, Check, Copy, CreditCard, Loader2, Lock, ShieldCheck, UploadCloud } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { SegmentedToggle } from "@/components/dashboard/settings";
import { formatPlanPrice } from "@/lib/planPricing";

interface CheckoutPlan { id: number; code: string; name: string; priceMonthlyUsd: number; maxUsers: number; maxShipmentsPerMonth: number; features: Record<string, unknown> }
type PaymentKey = "CARD" | "BANK_TRANSFER" | "JAZZCASH" | "EASYPAISA" | "SADAPAY";
interface PaymentMethod {
  key: PaymentKey; label: string; sublabel: string; logo?: string;
  bankName?: string; accountTitle?: string; accountLabel?: string; accountValue?: string; gradient?: string; instructions?: string;
}

type CheckoutLoadPhase =
  | { status: "loading" }
  | { status: "ready"; plans: CheckoutPlan[]; role: string };

type CheckoutActionPhase =
  | { status: "idle" }
  | { status: "uploading_receipt" }
  | { status: "submitting_manual" }
  | { status: "redirecting_card" };

interface CheckoutState {
  load: CheckoutLoadPhase;
  action: CheckoutActionPhase;
  selectedPlanCode: string;
  billingCycle: "monthly" | "yearly";
  cardAvailable: boolean;
  cardReason: string;
  activeTab: PaymentKey;
  referenceId: string;
  receiptUrl: string;
  copiedField: string | null;
}

type CheckoutEvent =
  | { type: "load_start" }
  | { type: "load_complete"; plans: CheckoutPlan[]; role: string; selectedPlanCode: string; cardAvailable: boolean; cardReason?: string; activeTab?: PaymentKey }
  | { type: "select_plan"; code: string }
  | { type: "set_cycle"; cycle: "monthly" | "yearly" }
  | { type: "set_tab"; tab: PaymentKey }
  | { type: "set_reference_id"; value: string }
  | { type: "set_copied"; field: string | null }
  | { type: "upload_start" }
  | { type: "upload_success"; url: string }
  | { type: "upload_end" }
  | { type: "card_checkout_start" }
  | { type: "card_unavailable"; reason?: string }
  | { type: "card_checkout_failed" }
  | { type: "manual_submit_start" }
  | { type: "manual_submit_end" };

const DEFAULT_CARD_REASON = "Card payments are temporarily unavailable while verification is in progress.";

function createInitialCheckoutState(planParam: string, cycleParam: "monthly" | "yearly"): CheckoutState {
  return {
    load: { status: "loading" },
    action: { status: "idle" },
    selectedPlanCode: planParam,
    billingCycle: cycleParam,
    cardAvailable: false,
    cardReason: DEFAULT_CARD_REASON,
    activeTab: "BANK_TRANSFER",
    referenceId: "",
    receiptUrl: "",
    copiedField: null,
  };
}

function checkoutReducer(state: CheckoutState, event: CheckoutEvent): CheckoutState {
  switch (event.type) {
    case "load_start":
      return { ...state, load: { status: "loading" } };
    case "load_complete":
      return {
        ...state,
        load: { status: "ready", plans: event.plans, role: event.role },
        selectedPlanCode: event.selectedPlanCode,
        cardAvailable: event.cardAvailable,
        cardReason: event.cardReason ?? state.cardReason,
        activeTab: event.activeTab ?? state.activeTab,
      };
    case "select_plan":
      return { ...state, selectedPlanCode: event.code };
    case "set_cycle":
      return { ...state, billingCycle: event.cycle };
    case "set_tab":
      return { ...state, activeTab: event.tab };
    case "set_reference_id":
      return { ...state, referenceId: event.value };
    case "set_copied":
      return { ...state, copiedField: event.field };
    case "upload_start":
      return { ...state, action: { status: "uploading_receipt" } };
    case "upload_success":
      return { ...state, receiptUrl: event.url, action: { status: "idle" } };
    case "upload_end":
      return state.action.status === "uploading_receipt" ? { ...state, action: { status: "idle" } } : state;
    case "card_checkout_start":
      return { ...state, action: { status: "redirecting_card" } };
    case "card_unavailable":
      return {
        ...state,
        cardAvailable: false,
        cardReason: event.reason ?? state.cardReason,
        action: { status: "idle" },
      };
    case "card_checkout_failed":
      return state.action.status === "redirecting_card" ? { ...state, action: { status: "idle" } } : state;
    case "manual_submit_start":
      return { ...state, action: { status: "submitting_manual" } };
    case "manual_submit_end":
      return state.action.status === "submitting_manual" ? { ...state, action: { status: "idle" } } : state;
  }
}

const MANAGE_ROLES = ["OWNER", "ADMIN"];
const METHODS: PaymentMethod[] = [
  { key: "CARD", label: "Debit/Credit Cards", sublabel: "Visa, Mastercard" },
  {
    key: "BANK_TRANSFER", label: "Bank Transfer", sublabel: "Allied Bank", logo: "/logo/alliedbank.png",
    bankName: "Allied Bank Limited (ABL)", accountTitle: "Zeeshan Ahmad Chaudhry", accountLabel: "IBAN",
    accountValue: "PK95ABPA0010010882520048", gradient: "from-blue-800 via-blue-900 to-slate-950",
    instructions: "Transfer the total amount to our Allied Bank account, then enter your transaction reference (TID) below.",
  },
  {
    key: "JAZZCASH", label: "Jazz Cash", sublabel: "Mobile Wallet", logo: "/logo/jazzcash.png",
    bankName: "JazzCash Mobile Wallet", gradient: "from-rose-600 via-red-700 to-amber-700",
    instructions: "Send the total amount via JazzCash wallet transfer, then enter your TID / reference number below.",
  },
  {
    key: "EASYPAISA", label: "Easy Paisa", sublabel: "Mobile Wallet", logo: "/logo/easypaisa.svg",
    bankName: "Easypaisa Mobile Wallet", gradient: "from-green-600 to-emerald-800",
    instructions: "Send the total amount via Easypaisa wallet transfer, then enter your TID / reference number below.",
  },
  {
    key: "SADAPAY", label: "Sada Pay", sublabel: "Mobile Wallet", logo: "/logo/sadapay.png",
    bankName: "SadaPay Mobile Wallet", accountTitle: "Mohid Faisal", accountLabel: "Mobile Number",
    accountValue: "0321 4067 018", gradient: "from-teal-500 to-cyan-700",
    instructions: "Send the total amount via SadaPay transfer, then enter your transaction reference number below.",
  },
];

function Notice({ title, message, cta }: { title: string; message: string; cta: string }) {
  return (
    <div className="p-6 max-w-xl mx-auto">
      <Card className="p-6 text-center space-y-3 rounded-2xl">
        <h2 className="text-lg font-bold">{title}</h2>
        <p className="text-sm text-muted-foreground">{message}</p>
        <Button asChild variant="outline" className="rounded-xl"><Link href="/dashboard/settings/billing">{cta}</Link></Button>
      </Card>
    </div>
  );
}

function BillingCheckoutInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const planParam = (searchParams.get("plan") || "").trim();
  const cycleParam: "monthly" | "yearly" = searchParams.get("cycle") === "yearly" ? "yearly" : "monthly";

  const [state, dispatch] = useReducer(
    checkoutReducer,
    { planParam, cycleParam },
    ({ planParam: p, cycleParam: c }) => createInitialCheckoutState(p, c)
  );
  const loadAbortRef = useRef<AbortController | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const loadData = useCallback(async () => {
    loadAbortRef.current?.abort();
    const controller = new AbortController();
    loadAbortRef.current = controller;

    dispatch({ type: "load_start" });
    try {
      const [uRes, pRes, sRes] = await Promise.all([
        fetch("/api/org/usage", { signal: controller.signal }),
        fetch("/api/plans", { signal: controller.signal }),
        fetch("/api/billing/status", { signal: controller.signal }).catch((err) => {
          if (err instanceof DOMException && err.name === "AbortError") throw err;
          return null;
        }),
      ]);
      const [uData, pData] = await Promise.all([uRes.json().catch(() => ({})), pRes.json().catch(() => ({}))]);
      if (controller.signal.aborted) return;

      const role = uRes.ok ? uData.role || "" : "";
      const paid: CheckoutPlan[] = pRes.ok
        ? (pData.plans ?? []).filter((p: CheckoutPlan) => p.code !== "trial" && p.code !== "free")
        : [];
      const selectedPlanCode = paid.length > 0 ? paid.find((p) => p.code === planParam)?.code ?? paid[0].code : planParam;

      let cardAvailable = false;
      let cardReason: string | undefined;
      let activeTab: PaymentKey | undefined;
      if (sRes?.ok) {
        const sData = await sRes.json().catch(() => null);
        if (controller.signal.aborted) return;
        cardAvailable = Boolean(sData?.cardAvailable);
        if (sData?.reason) cardReason = sData.reason;
        activeTab = cardAvailable ? "CARD" : "BANK_TRANSFER";
      }

      dispatch({ type: "load_complete", plans: paid, role, selectedPlanCode, cardAvailable, cardReason, activeTab });
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      toast.error("Failed to load checkout details.");
      dispatch({ type: "load_complete", plans: [], role: "", selectedPlanCode: planParam, cardAvailable: false });
    }
  }, [planParam]);

  useEffect(() => {
    void loadData();
    return () => {
      loadAbortRef.current?.abort();
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, [loadData]);

  const plans = state.load.status === "ready" ? state.load.plans : [];
  const role = state.load.status === "ready" ? state.load.role : "";
  const plan = plans.find((p) => p.code === state.selectedPlanCode) ?? null;
  const uploading = state.action.status === "uploading_receipt";
  const submitting = state.action.status === "submitting_manual";
  const checkoutBusy = state.action.status === "redirecting_card";

  const handleCopy = async (value: string, field: string) => {
    try {
      await navigator.clipboard.writeText(value.replace(/\s+/g, ""));
      dispatch({ type: "set_copied", field });
      toast.success(`${field} copied!`);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => dispatch({ type: "set_copied", field: null }), 1800);
    } catch {
      toast.error("Could not copy automatically.");
    }
  };

  const handleUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || state.action.status !== "idle") return;
    dispatch({ type: "upload_start" });
    const fd = new FormData();
    fd.append("file", file);
    try {
      const res = await fetch("/api/upload", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Upload failed");
      dispatch({ type: "upload_success", url: data.url });
      toast.success("Receipt uploaded!");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to upload receipt");
      dispatch({ type: "upload_end" });
    }
  };

  const handleCardCheckout = async () => {
    if (!plan || state.action.status !== "idle") return;
    dispatch({ type: "card_checkout_start" });
    try {
      const res = await fetch("/api/billing/checkout", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planCode: plan.code, billingCycle: state.billingCycle }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.code === "SAFEPAY_NOT_CONFIGURED" || data.code === "SAFEPAY_UNAVAILABLE" || res.status === 503) {
          dispatch({ type: "card_unavailable", reason: data.error });
          toast.info("Card payment is currently unavailable. Please choose Bank Transfer, Jazz Cash, Easy Paisa, or Sada Pay.");
          return;
        }
        throw new Error(data.error || "Could not start checkout");
      }
      if (data.url) { window.location.href = data.url; return; }
      throw new Error("No checkout URL returned");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not start checkout");
      dispatch({ type: "card_checkout_failed" });
    }
  };

  const handleManualSubmit = async (e: FormEvent, numericTotal: number) => {
    e.preventDefault();
    if (!plan || state.activeTab === "CARD" || state.action.status !== "idle") return;
    if (!state.referenceId.trim()) return void toast.error("Please enter the Transaction ID / Ref #.");
    dispatch({ type: "manual_submit_start" });
    try {
      const res = await fetch("/api/billing/manual-payment/submit", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          planCode: plan.code,
          amount: numericTotal,
          method: state.activeTab,
          referenceId: state.referenceId.trim(),
          receiptUrl: state.receiptUrl || undefined,
          billingCycle: state.billingCycle,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to submit payment proof");
      toast.success("Payment proof submitted! Your plan will be activated once verified by our team.");
      router.push("/dashboard/settings/billing");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to submit payment proof");
    } finally {
      dispatch({ type: "manual_submit_end" });
    }
  };

  if (state.load.status === "loading") return <div className="p-6 max-w-6xl mx-auto flex items-center justify-center min-h-[360px] text-muted-foreground gap-2"><Loader2 className="w-5 h-5 animate-spin" />Loading checkout…</div>;
  if (!MANAGE_ROLES.includes(role)) return <Notice title="Restricted Access" message="Only organization owners and admins can upgrade plans." cta="Back to Plan & Billing" />;
  if (!plan) return <Notice title="No Plan Selected" message="Please choose a subscription plan to continue." cta="Choose a Plan" />;

  const f = (plan.features || {}) as Record<string, unknown>;
  const currency = typeof f.currency === "string" ? f.currency : "PKR";
  const baseMonthly = Number(plan.priceMonthlyUsd) || 0;
  const disc = f.yearlyDiscountPercent !== undefined && Number.isFinite(Number(f.yearlyDiscountPercent)) ? Number(f.yearlyDiscountPercent) : 15;
  const rawAnnual = baseMonthly * 12;
  const annualTotal = f.annualPrice !== undefined && Number.isFinite(Number(f.annualPrice)) ? Number(f.annualPrice) : rawAnnual * (1 - disc / 100);
  const subtotal = state.billingCycle === "yearly" ? rawAnnual : baseMonthly;
  const totalDue = state.billingCycle === "yearly" ? annualTotal : baseMonthly;
  const savings = state.billingCycle === "yearly" ? Math.max(0, rawAnnual - annualTotal) : 0;
  const numericTotal = totalDue > 0 && totalDue < 10 ? Number(totalDue.toFixed(2)) : Math.round(totalDue);
  const activeMethod = METHODS.find((m) => m.key === state.activeTab)!;

  return (
    <div className="max-w-5xl mx-auto p-3 sm:p-4 space-y-3.5">
      <div className="flex items-center gap-2.5">
        <Link href="/dashboard/settings/billing"><Button variant="outline" size="icon" className="h-9 w-9 rounded-full" aria-label="Back to Plan & Billing"><ArrowLeft className="h-4 w-4" /></Button></Link>
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-2xl sm:text-3xl font-bold leading-tight">Select Payment Method</h1>
            <span className="text-[11px] font-bold uppercase px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200/70 capitalize">{plan.name} Plan</span>
          </div>
          <p className="text-xs text-muted-foreground">Complete your subscription upgrade below.</p>
        </div>
      </div>

      <Card className="rounded-2xl shadow-sm overflow-hidden gap-0 py-0">
        <div className="px-3 sm:px-4 py-3 bg-slate-50/80 dark:bg-slate-950/50 border-b grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
          {METHODS.map((tab) => {
            const sel = state.activeTab === tab.key;
            const dis = tab.key === "CARD" && !state.cardAvailable;
            return (
              <button key={tab.key} type="button" onClick={() => dispatch({ type: "set_tab", tab: tab.key })} className={`relative flex flex-col items-center gap-1.5 rounded-xl px-2.5 py-2.5 text-center border transition-all cursor-pointer ${sel ? "bg-white dark:bg-slate-900 border-indigo-500 ring-2 ring-indigo-500/15 shadow-sm" : dis ? "bg-slate-100/70 dark:bg-slate-900/30 opacity-70" : "bg-white/80 dark:bg-slate-900/50 hover:border-slate-300"}`}>
                {dis && <span className="absolute top-1.5 right-1.5 text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-700 leading-none">Unavailable</span>}
                <div className="w-9 h-9 rounded-lg bg-slate-50 dark:bg-slate-800 flex items-center justify-center p-1">
                  {tab.logo ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={tab.logo} alt={tab.label} className={`w-full h-full object-contain ${dis ? "grayscale" : ""}`} />
                  ) : <CreditCard className={`w-5 h-5 ${dis ? "text-slate-400" : sel ? "text-indigo-600" : "text-sky-500"}`} />}
                </div>
                <p className={`text-xs font-bold leading-tight ${sel ? "text-indigo-700 dark:text-indigo-300" : ""}`}>{tab.label}</p>
                <p className="text-[10px] text-muted-foreground leading-none">{tab.sublabel}</p>
              </button>
            );
          })}
        </div>

        <CardContent className="p-3.5 sm:p-4 grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          <div className="lg:col-span-7 space-y-3.5">
            {state.activeTab === "CARD" ? (
              <div className="rounded-xl border p-4 space-y-3 bg-slate-50/50 dark:bg-slate-950/30">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2.5"><CreditCard className="w-5 h-5 text-indigo-600" /><h2 className="font-bold text-base">Debit / Credit Card (Safepay)</h2></div>
                  <div className="flex gap-1.5 text-[10px] font-bold">
                    <span className="px-2 py-0.5 rounded border text-blue-700">VISA</span>
                    <span className="px-2 py-0.5 rounded border text-rose-600">Mastercard</span>
                    <span className="px-2 py-0.5 rounded border text-emerald-700">PayPak</span>
                  </div>
                </div>
                {state.cardAvailable ? (
                  <>
                    <p className="text-sm text-muted-foreground leading-relaxed">You will be redirected to Safepay&apos;s PCI-DSS encrypted checkout page to enter your card details securely. Your plan activates automatically right after payment.</p>
                    <Button type="button" disabled={checkoutBusy} onClick={() => void handleCardCheckout()} className="w-full h-10 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-sm">
                      {checkoutBusy ? <><Loader2 className="w-4 h-4 animate-spin mr-2" />Redirecting to Safepay…</> : <><Lock className="w-4 h-4 mr-2" />Pay {formatPlanPrice(numericTotal, currency)} Securely</>}
                    </Button>
                  </>
                ) : (
                  <div className="rounded-xl border border-amber-200 bg-amber-50/80 dark:bg-amber-950/30 p-4 space-y-3">
                    <div className="flex items-start gap-2.5">
                      <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                      <div><p className="text-sm font-bold text-amber-900 dark:text-amber-200">Card payments are currently unavailable</p><p className="text-xs text-amber-800/90 dark:text-amber-300/90 mt-1">{state.cardReason}</p></div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {METHODS.filter((m) => m.key !== "CARD").map((alt) => (
                        <Button key={alt.key} type="button" size="sm" variant="outline" onClick={() => dispatch({ type: "set_tab", tab: alt.key })} className="bg-white dark:bg-slate-900 text-xs font-semibold">Use {alt.label}</Button>
                      ))}
                    </div>
                  </div>
                )}
                <p className="text-xs text-slate-400 flex items-center gap-1.5"><ShieldCheck className="w-4 h-4 text-emerald-500" />Card details are never stored on our servers.</p>
              </div>
            ) : (
              <form onSubmit={(e) => void handleManualSubmit(e, numericTotal)} className="space-y-3">
                <div className={`rounded-xl bg-gradient-to-br ${activeMethod.gradient} text-white p-3.5 shadow-md space-y-2.5`}>
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2.5">
                      <div className="w-9 h-9 rounded-lg bg-white p-1 flex items-center justify-center shrink-0">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={activeMethod.logo} alt={activeMethod.bankName || activeMethod.label} className="w-full h-full object-contain" />
                      </div>
                      <div>
                        <p className="font-bold text-sm leading-tight">{activeMethod.bankName}</p>
                        {activeMethod.accountTitle && <p className="text-[11px] text-white/80">Account Title: {activeMethod.accountTitle}</p>}
                      </div>
                    </div>
                    <Badge className="bg-white/20 text-white border-0 text-[10px]">Manual Transfer</Badge>
                  </div>
                  {activeMethod.accountValue && activeMethod.accountLabel && (
                    <div className="flex items-center justify-between gap-2 rounded-lg bg-black/20 px-3 py-2">
                      <div className="min-w-0">
                        <span className="text-[10px] uppercase text-white/75 block">{activeMethod.accountLabel}</span>
                        <span className="font-mono font-bold text-sm break-all">{activeMethod.accountValue}</span>
                      </div>
                      <Button type="button" size="sm" variant="secondary" onClick={() => void handleCopy(activeMethod.accountValue!, activeMethod.accountLabel!)} className="shrink-0 h-8 text-xs font-bold bg-white/95 text-slate-900">
                        {state.copiedField === activeMethod.accountLabel ? <><Check className="w-3.5 h-3.5 mr-1 text-emerald-600" />Copied</> : <><Copy className="w-3.5 h-3.5 mr-1" />Copy</>}
                      </Button>
                    </div>
                  )}
                </div>
                <p className="text-xs text-muted-foreground">{activeMethod.instructions}</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label htmlFor="checkout-tid" className="text-xs font-bold">Transaction ID / Ref # <span className="text-rose-500">*</span></Label>
                    <Input id="checkout-tid" placeholder="e.g. TID / Ref No" value={state.referenceId} onChange={(e) => dispatch({ type: "set_reference_id", value: e.target.value })} required className="h-10 rounded-xl" />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs font-bold">Receipt Screenshot (optional)</Label>
                    <Button type="button" variant="outline" disabled={uploading} asChild className={`w-full h-10 rounded-xl px-3.5 justify-center cursor-pointer ${state.receiptUrl ? "border-emerald-300 bg-emerald-50/70 text-emerald-700" : ""}`}>
                      <label className="flex w-full items-center justify-center gap-2 cursor-pointer">
                        {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : state.receiptUrl ? <Check className="w-4 h-4" /> : <UploadCloud className="w-4 h-4" />}
                        <span className="text-xs font-semibold truncate">{uploading ? "Uploading…" : state.receiptUrl ? "Receipt Uploaded (Change)" : "Upload Receipt"}</span>
                        <input type="file" accept="image/*" className="hidden" onChange={(e) => void handleUpload(e)} disabled={uploading} />
                      </label>
                    </Button>
                  </div>
                </div>
                <div className="flex flex-col sm:flex-row gap-2.5 pt-0.5">
                  <Button type="submit" disabled={submitting || uploading} className="flex-1 h-10 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold">
                    {submitting ? <><Loader2 className="w-4 h-4 animate-spin mr-2" />Submitting Payment…</> : `Submit Payment (${formatPlanPrice(numericTotal, currency)})`}
                  </Button>
                  <Button type="button" variant="outline" disabled={submitting} onClick={() => router.push("/dashboard/settings/billing")} className="h-10 rounded-xl px-5">Cancel</Button>
                </div>
              </form>
            )}
          </div>

          <div className="lg:col-span-5 rounded-xl border bg-slate-50/80 dark:bg-slate-950/40 p-4 space-y-3">
            <h2 className="font-extrabold text-base">Order Summary</h2>
            {plans.length > 1 && (
              <div className="flex flex-wrap gap-1.5">
                {plans.map((p) => (
                  <button key={p.code} type="button" onClick={() => dispatch({ type: "select_plan", code: p.code })} className={`px-3 py-1 rounded-lg text-xs font-bold capitalize border cursor-pointer ${p.code === plan.code ? "bg-indigo-600 text-white border-indigo-600" : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700"}`}>
                    {p.name}
                  </button>
                ))}
              </div>
            )}
            <SegmentedToggle
              value={state.billingCycle}
              onChange={(cycle) => dispatch({ type: "set_cycle", cycle })}
              className="grid grid-cols-2 w-full"
              activeClassName="bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm"
              options={[
                { id: "monthly", label: "Monthly" },
                { id: "yearly", label: <>Yearly <span className="text-emerald-600">(-{disc}%)</span></> },
              ]}
            />
            <div className="space-y-2 text-xs sm:text-sm pt-0.5">
              <div className="flex justify-between text-muted-foreground"><span className="capitalize">{plan.name} Plan ({state.billingCycle === "yearly" ? "12 months" : "1 month"})</span><span className="font-semibold text-foreground tabular-nums">{formatPlanPrice(subtotal, currency)}</span></div>
              {savings > 0 && <div className="flex justify-between text-emerald-600 text-xs font-semibold"><span>Annual Discount ({disc}%)</span><span className="tabular-nums">-{formatPlanPrice(savings, currency)}</span></div>}
              <div className="flex justify-between text-muted-foreground text-xs"><span>Payment Method</span><span className="font-semibold text-foreground">{activeMethod.label}</span></div>
            </div>
            <div className="border-t pt-2.5 flex items-baseline justify-between gap-2">
              <span className="font-bold text-sm">Total Amount</span>
              <span className="text-xl font-extrabold text-orange-600 dark:text-orange-400 tabular-nums">{formatPlanPrice(numericTotal, currency)}</span>
            </div>
            <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
              <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0" />
              <span>{state.activeTab === "CARD" && state.cardAvailable ? "Instant activation upon successful payment." : "Your plan activates promptly once your transfer proof is verified."}</span>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

export default function BillingCheckoutPage() {
  return (
    <Suspense fallback={<div className="p-6 text-center text-muted-foreground">Loading checkout…</div>}>
      <BillingCheckoutInner />
    </Suspense>
  );
}
