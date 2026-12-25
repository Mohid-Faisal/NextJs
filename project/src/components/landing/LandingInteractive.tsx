"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Search, Check, Plus, Send, ArrowRight, Sparkles, Loader2, Globe } from "lucide-react";
import { toast } from "sonner";
import { formatPlanPrice } from "@/lib/planPricing";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { FaqItem } from "@/lib/seo";

export type PublicPlan = {
  id: number; code: string; name: string; priceMonthly: number; annualPrice?: number;
  currency: string; maxUsers: number; maxShipmentsPerMonth: number;
  description: string; featuresList: string[]; yearlyDiscountPercent: number;
};

interface ApiPlanRow {
  id: number; code: string; localCurrency?: string; localPriceMonthly?: number;
  priceMonthlyUsd?: number; features?: { currency?: string; annualPrice?: number | string } | null;
}

const CURRENCIES = ["PKR", "USD", "EUR", "GBP", "AED", "SAR", "CAD", "AUD", "INR", "SGD"];
const FREE_TRIAL_FEATURES = [
  "Full shipment booking & tracking", "Customer & vendor portals",
  "Invoice PDF & waybill generation", "No credit card required",
];
const DEMO_SERVICES = [
  "Platform Demo", "Multi-Branch Enterprise Setup", "Rate & Accounting Migration",
  "Custom Carrier Integration", "General Inquiry",
];
const INITIAL_CONTACT = { company: "", name: "", phone: "", email: "", service: "", message: "" };
const CONTACT_ROWS: { id: string; name: "company" | "name" | "phone" | "email"; label: string; placeholder: string; type?: string; required?: boolean; tabular?: boolean }[][] = [
  [
    { id: "landing-company", name: "company", label: "Company", placeholder: "Your courier company" },
    { id: "landing-name", name: "name", label: "Name *", placeholder: "Your full name", required: true },
  ],
  [
    { id: "landing-phone", name: "phone", label: "Phone", placeholder: "+92 300 000 0000", type: "tel", tabular: true },
    { id: "landing-email", name: "email", label: "Work email *", placeholder: "you@company.com", type: "email", required: true },
  ],
];

export function HeroDemoButton() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);

  const handleLaunchDemo = async () => {
    if (loading) return;
    setLoading(true);
    try {
      const response = await fetch("/api/auth/demo", { method: "POST" });
      const data = await response.json().catch(() => ({}));
      if (response.ok) {
        toast.success(data.message || "Welcome to the live demo workspace!");
        router.push("/dashboard");
        router.refresh();
      } else toast.error(data.message || data.error || "Unable to launch demo. Please try again.");
    } catch {
      toast.error("Unable to launch demo. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <button
      type="button"
      onClick={handleLaunchDemo}
      disabled={loading}
      className="inline-flex items-center gap-2.5 rounded-lg bg-[#0057FF] hover:bg-[#0046D5] disabled:opacity-75 px-6 py-3.5 text-base font-semibold text-white shadow-lg shadow-[#0057FF]/25 transition-colors duration-200 cursor-pointer"
    >
      {loading ? <><Loader2 className="w-4 h-4 animate-spin" />Launching demo...</> : <>Try live demo<ArrowRight className="w-4 h-4" /></>}
    </button>
  );
}

export function QuickTrackForm() {
  const router = useRouter();
  const [bookingId, setBookingId] = useState("");
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const trimmed = bookingId.trim();
        router.push(trimmed ? `/tracking?bookingId=${encodeURIComponent(trimmed)}` : "/tracking");
      }}
      className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 w-full max-w-xl"
      role="search"
      aria-label="Track a shipment by booking ID"
    >
      <div className="relative flex-1">
        <Search className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
        <Input
          type="text"
          value={bookingId}
          onChange={(e) => setBookingId(e.target.value)}
          placeholder="Booking ID (e.g. 420001)"
          aria-label="Booking ID"
          className="h-12 pl-11 pr-4 rounded-lg bg-white border-blue-200 text-base text-[#0B1F3A] placeholder:text-slate-400 tabular-nums shadow-sm focus-visible:ring-[#0057FF]"
        />
      </div>
      <Button type="submit" className="h-12 px-6 rounded-lg bg-[#0B1F3A] text-white hover:bg-[#0057FF] text-base font-semibold shrink-0 cursor-pointer shadow-sm transition-colors duration-200">
        Track shipment
      </Button>
    </form>
  );
}

function PricingTierCard({
  variant, title, badge, description, priceText, intervalText, billingNote, features, ctaLabel,
}: {
  variant: "trial" | "standard" | "popular"; title: string; badge?: ReactNode; description: string;
  priceText: string; intervalText: string; billingNote: ReactNode; features: string[]; ctaLabel: string;
}) {
  const isPopular = variant === "popular";
  const isTrial = variant === "trial";
  const cardTone = isTrial
    ? "border border-dashed border-blue-300/80 bg-[#F5F9FF] hover:-translate-y-1 hover:border-blue-400 hover:bg-white hover:shadow-[0_16px_36px_-14px_rgba(0,87,255,0.12)]"
    : isPopular
      ? "overflow-hidden border-2 border-[#0057FF] bg-gradient-to-b from-[#EFF6FF] via-white to-[#E6F0FF] text-[#0B1F3A] shadow-[0_22px_48px_-14px_rgba(0,87,255,0.22)] ring-1 ring-[#0057FF]/15 hover:-translate-y-1.5"
      : "border border-blue-200/70 bg-white text-[#0B1F3A] shadow-[0_2px_14px_-4px_rgba(11,31,58,0.06)] hover:-translate-y-1 hover:border-blue-400/70 hover:shadow-[0_18px_38px_-14px_rgba(0,87,255,0.14)]";
  const ctaTone = isTrial
    ? "border border-blue-200 bg-white hover:bg-[#0057FF] hover:border-[#0057FF] text-[#0B1F3A] hover:text-white shadow-xs"
    : isPopular
      ? "bg-[#0057FF] hover:bg-[#0046D5] text-white shadow-md shadow-[#0057FF]/25"
      : "bg-[#0B1F3A] hover:bg-[#0057FF] text-white";

  return (
    <div className={`relative flex flex-col justify-between rounded-2xl p-4 xl:p-5 transition-all duration-300 ${cardTone}`}>
      {isPopular && <div className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-[#0057FF] via-[#3B82F6] to-[#0057FF]" aria-hidden="true" />}
      <div className="relative">
        <div className="flex items-center justify-between gap-2">
          <h3 className={`text-base font-bold tracking-tight text-[#0B1F3A] ${!isTrial ? "capitalize" : ""}`}>{title}</h3>
          {badge}
        </div>
        <p className="mt-1.5 text-xs sm:text-[13px] leading-snug text-[#475569] min-h-[2.6rem]">{description}</p>
        <div className="mt-3 flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
          <span className="font-display text-[1.45rem] xl:text-[1.7rem] 2xl:text-[1.95rem] leading-[1.05] tracking-[-0.03em] font-bold text-[#0B1F3A] tabular-nums whitespace-nowrap">{priceText}</span>
          <span className="text-xs font-medium text-[#475569]">{intervalText}</span>
        </div>
        <div className="mt-1 min-h-[1rem]">{billingNote}</div>
        <div className={`my-3.5 border-t ${isTrial ? "border-blue-200/70" : isPopular ? "border-blue-200" : "border-blue-100"}`} />
        <ul className="space-y-1.5 text-[13px] text-[#0B1F3A]/90">
          {features.map((feature, idx) => (
            <li key={idx} className="flex items-start gap-2">
              <span className={`mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[#0057FF] ${isTrial ? "bg-blue-100" : isPopular ? "bg-[#0057FF]/15" : "bg-blue-50"}`}>
                <Check className="h-2.5 w-2.5 stroke-[2.75]" />
              </span>
              <span className="leading-snug">{feature}</span>
            </li>
          ))}
        </ul>
      </div>
      <div className="relative mt-4">
        <Link href="/auth/signup" className={`group inline-flex w-full items-center justify-center gap-2 rounded-xl py-2 px-3.5 text-sm font-semibold transition-all duration-200 ${ctaTone}`}>
          <span>{ctaLabel}</span>
          <ArrowRight className="w-3.5 h-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
        </Link>
      </div>
    </div>
  );
}

export function PricingSectionClient({
  plans, trialDays = 7, trialDescription, trialFeatures,
}: {
  plans: PublicPlan[]; trialDays?: number; trialDescription?: string; trialFeatures?: string[];
}) {
  const [annual, setAnnual] = useState(false);
  const [displayPlans, setDisplayPlans] = useState<PublicPlan[]>(plans);
  const [selectedCurrency, setSelectedCurrency] = useState(plans[0]?.currency || "PKR");
  const [currencyLoading, setCurrencyLoading] = useState(false);

  const applyConverted = (apiPlans: ApiPlanRow[]) => {
    const byId = new Map(apiPlans.map((p) => [p.id, p]));
    const byCode = new Map(apiPlans.map((p) => [p.code, p]));
    setDisplayPlans((prev) =>
      prev.map((p) => {
        const m = byId.get(p.id) ?? byCode.get(p.code);
        if (!m) return p;
        const annualRaw = m.features?.annualPrice;
        return {
          ...p,
          priceMonthly: typeof m.localPriceMonthly === "number" ? m.localPriceMonthly : Number(m.priceMonthlyUsd ?? p.priceMonthly),
          annualPrice: annualRaw !== undefined && Number.isFinite(Number(annualRaw)) ? Number(annualRaw) : undefined,
          currency: m.localCurrency || m.features?.currency || p.currency,
        };
      })
    );
    const detected = apiPlans.find((p) => p.code !== "trial" && p.code !== "free")?.localCurrency || apiPlans[0]?.localCurrency;
    if (detected) setSelectedCurrency(detected);
  };

  useEffect(() => {
    if ((plans[0]?.currency || "PKR") !== "PKR") return;
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (!tz || tz === "Asia/Karachi") return;
    let cancelled = false;
    fetch(`/api/plans?tz=${encodeURIComponent(tz)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => { if (!cancelled && Array.isArray(json?.plans) && json.plans.length > 0) applyConverted(json.plans); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [plans]);

  const handleCurrencyChange = async (curr: string) => {
    setSelectedCurrency(curr);
    setCurrencyLoading(true);
    try {
      const res = await fetch(`/api/plans?currency=${encodeURIComponent(curr)}`);
      if (!res.ok) return;
      const json = await res.json();
      if (Array.isArray(json.plans) && json.plans.length > 0) applyConverted(json.plans);
    } catch { /* ignore */ } finally { setCurrencyLoading(false); }
  };

  const discounts = displayPlans.map((p) => p.yearlyDiscountPercent).filter((d) => Number.isFinite(d) && d > 0);
  const maxD = discounts.length ? Math.max(...discounts) : 0;
  const minD = discounts.length ? Math.min(...discounts) : 0;
  const toggleDiscountLabel = maxD <= 0 ? null : minD === maxD ? `Save ${Math.round(maxD)}%` : `Save up to ${Math.round(maxD)}%`;
  const totalCards = 1 + displayPlans.length;
  const colsClass = totalCards >= 5 ? "lg:grid-cols-5" : totalCards === 4 ? "lg:grid-cols-4" : totalCards === 3 ? "lg:grid-cols-3" : "lg:grid-cols-2";

  return (
    <div>
      <div className="flex flex-col items-center text-center mb-5">
        <h2 className="font-display font-bold text-[#0B1F3A] text-[clamp(1.375rem,2.6vw,2.375rem)] leading-[1.1] tracking-[-0.03em] md:whitespace-nowrap">
          Plans built to scale with your shipment volume.
        </h2>
        <p className="mt-1.5 text-sm sm:text-base text-[#475569] leading-[1.5] max-w-4xl">
          Start with a {trialDays}-day free trial and upgrade as your branches, staff seats, and monthly consignments grow.
        </p>
        <div className="mt-3.5 flex flex-wrap items-center justify-center gap-3">
          <div role="radiogroup" aria-label="Billing interval" className="inline-flex items-center gap-1 rounded-full border border-blue-200/80 bg-[#F0F6FF] p-1 shadow-xs">
            {[false, true].map((isYearly) => (
              <button
                key={String(isYearly)}
                type="button"
                role="radio"
                aria-checked={annual === isYearly}
                onClick={() => setAnnual(isYearly)}
                className={`inline-flex items-center gap-2 px-4 py-1.5 text-sm font-semibold rounded-full transition-all duration-200 cursor-pointer ${
                  annual === isYearly ? "bg-[#0057FF] text-white shadow-sm" : "text-[#475569] hover:text-[#0B1F3A]"
                }`}
              >
                <span>{isYearly ? "Annual" : "Monthly billing"}</span>
                {isYearly && toggleDiscountLabel && (
                  <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold tracking-tight transition-colors ${annual ? "bg-white/20 text-white" : "bg-[#0057FF]/12 text-[#0057FF]"}`}>
                    {toggleDiscountLabel}
                  </span>
                )}
              </button>
            ))}
          </div>
          <div className="inline-flex items-center gap-1.5 rounded-full border border-blue-200/80 bg-white px-3 py-1 shadow-xs">
            <Globe className="w-3.5 h-3.5 text-[#0057FF]" />
            <Select value={selectedCurrency} onValueChange={handleCurrencyChange} disabled={currencyLoading}>
              <SelectTrigger className="h-7 w-[82px] border-0 bg-transparent p-0 text-xs font-semibold text-[#0B1F3A] focus:ring-0 shadow-none"><SelectValue /></SelectTrigger>
              <SelectContent>{CURRENCIES.map((curr) => <SelectItem key={curr} value={curr} className="text-xs font-medium">{curr}</SelectItem>)}</SelectContent>
            </Select>
          </div>
        </div>
      </div>

      <div className={`grid grid-cols-1 md:grid-cols-2 ${colsClass} gap-3 xl:gap-3.5 items-stretch`}>
        <PricingTierCard
          variant="trial"
          title={`${trialDays}-day free trial`}
          badge={<span className="shrink-0 rounded-full bg-blue-100 px-2.5 py-0.5 text-[11px] font-semibold text-[#0057FF]">Trial</span>}
          description={trialDescription || "Explore the complete courier and cargo platform with zero upfront commitment."}
          priceText={formatPlanPrice(0, displayPlans[0]?.currency || selectedCurrency || "PKR")}
          intervalText={`/ ${trialDays} days`}
          billingNote={<p className="text-[11px] font-medium text-[#475569]/85">No card required</p>}
          features={trialFeatures?.length ? trialFeatures : FREE_TRIAL_FEATURES}
          ctaLabel="Start free trial"
        />
        {displayPlans.map((plan) => {
          const isPopular = plan.code === "growth" || plan.code === "business";
          const d = plan.yearlyDiscountPercent;
          const annualTotal = plan.priceMonthly * 12 * (1 - d / 100);
          const displayPrice = plan.priceMonthly * (1 - (annual ? d / 100 : 0));
          return (
            <PricingTierCard
              key={plan.code}
              variant={isPopular ? "popular" : "standard"}
              title={plan.name}
              badge={isPopular ? <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#0057FF] px-2.5 py-0.5 text-[11px] font-semibold text-white shadow-sm"><Sparkles className="h-2.5 w-2.5" />Popular</span> : undefined}
              description={plan.description}
              priceText={formatPlanPrice(displayPrice, plan.currency)}
              intervalText="/ month"
              billingNote={
                annual ? (
                  <p className="text-[11px] font-medium tabular-nums flex items-center gap-1.5 text-[#475569]">
                    <span className="line-through opacity-60">{formatPlanPrice(plan.priceMonthly, plan.currency)}</span>
                    <span className="text-[#0057FF] font-semibold">Save {d}% ({formatPlanPrice(annualTotal, plan.currency)}/yr)</span>
                  </p>
                ) : (
                  <p className="text-[11px] font-medium text-[#475569]/85">Billed monthly</p>
                )
              }
              features={plan.featuresList}
              ctaLabel={`Choose ${plan.name}`}
            />
          );
        })}
      </div>
    </div>
  );
}

export function FaqAccordion({ faqs }: { faqs: FaqItem[] }) {
  const [openIndex, setOpenIndex] = useState<number | null>(0);
  const reduce = useReducedMotion();

  return (
    <div className="border-t border-blue-200/80 divide-y divide-blue-200/80 border-b">
      {faqs.map((item, idx) => {
        const isOpen = openIndex === idx;
        return (
          <div key={item.question}>
            <button
              type="button"
              onClick={() => setOpenIndex(isOpen ? null : idx)}
              aria-expanded={isOpen}
              className="w-full flex items-center justify-between gap-6 py-5 text-left text-[#0B1F3A] hover:text-[#0057FF] transition-colors duration-200 cursor-pointer"
            >
              <span className="text-base font-semibold">{item.question}</span>
              <Plus className={`w-5 h-5 shrink-0 transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${isOpen ? "rotate-45 text-[#0057FF]" : "text-[#475569]"}`} />
            </button>
            <AnimatePresence initial={false}>
              {isOpen && (
                <motion.div
                  key="content"
                  initial={reduce ? { opacity: 1 } : { height: 0, opacity: 0 }}
                  animate={{ height: "auto", opacity: 1 }}
                  exit={reduce ? { opacity: 0 } : { height: 0, opacity: 0 }}
                  transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                  className="overflow-hidden"
                >
                  <div className="pb-6 pr-8 text-base text-[#475569] leading-[1.6] max-w-[65ch]">{item.answer.replace(/—/g, ", ")}</div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        );
      })}
    </div>
  );
}

export function LandingContactForm() {
  const [formData, setFormData] = useState(INITIAL_CONTACT);
  const [privacyAccepted, setPrivacyAccepted] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setFormData((prev) => ({ ...prev, [e.target.name]: e.target.value }));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name.trim() || !formData.email.trim() || !formData.message.trim())
      return toast.error("Please fill in Name, Email and Message.");
    if (!privacyAccepted) return toast.error("Please accept the privacy policy.");

    setLoading(true);
    try {
      const res = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          company: formData.company || undefined,
          name: formData.name,
          phone: formData.phone || undefined,
          email: formData.email,
          service: formData.service || undefined,
          message: formData.message,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return toast.error(data.error || "Failed to send. Please try again or email us directly.");
      toast.success("Thank you for your message! Our team will reach out shortly.");
      setFormData(INITIAL_CONTACT);
      setPrivacyAccepted(false);
    } catch {
      toast.error("Failed to send. Please try again or email us directly.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      {CONTACT_ROWS.map((row, r) => (
        <div key={r} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {row.map((f) => (
            <div key={f.id} className="space-y-1.5">
              <Label htmlFor={f.id} className="text-sm font-medium text-[#0B1F3A]">{f.label}</Label>
              <Input
                id={f.id} name={f.name} type={f.type ?? "text"} value={formData[f.name]} onChange={handleChange}
                placeholder={f.placeholder} required={f.required}
                className={`h-11 rounded-lg border-blue-200 bg-white text-base text-[#0B1F3A] placeholder:text-slate-400 focus-visible:ring-[#0057FF] ${f.tabular ? "tabular-nums" : ""}`}
              />
            </div>
          ))}
        </div>
      ))}
      <div className="space-y-1.5">
        <Label className="text-sm font-medium text-[#0B1F3A]">Topic</Label>
        <Select value={formData.service} onValueChange={(service) => setFormData((prev) => ({ ...prev, service }))}>
          <SelectTrigger className="w-full h-11 rounded-lg border-blue-200 bg-white text-base text-[#0B1F3A] focus:ring-[#0057FF]">
            <SelectValue placeholder="Select an inquiry topic" />
          </SelectTrigger>
          <SelectContent className="bg-white text-[#0B1F3A] border-blue-200">
            {DEMO_SERVICES.map((topic) => <SelectItem key={topic} value={topic}>{topic}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="landing-message" className="text-sm font-medium text-[#0B1F3A]">Message *</Label>
        <Textarea
          id="landing-message" name="message" value={formData.message} onChange={handleChange} rows={4} required
          placeholder="Tell us about your shipment volume, branches, or onboarding goals."
          className="rounded-lg border-blue-200 bg-white text-base text-[#0B1F3A] placeholder:text-slate-400 focus-visible:ring-[#0057FF]"
        />
      </div>
      <div className="flex items-start gap-2.5">
        <Checkbox id="landing-privacy" checked={privacyAccepted} onCheckedChange={(v) => setPrivacyAccepted(!!v)} className="mt-1 border-blue-300 data-[state=checked]:bg-[#0057FF] data-[state=checked]:border-[#0057FF]" />
        <label htmlFor="landing-privacy" className="text-sm text-[#475569] cursor-pointer leading-relaxed">
          I agree to the processing of my inquiry in accordance with the{" "}
          <Link href="/privacy" className="text-[#0B1F3A] underline underline-offset-4 hover:text-[#0057FF] font-medium transition-colors duration-200">Privacy policy</Link>.
        </label>
      </div>
      <Button type="submit" disabled={loading} className="w-full h-12 rounded-lg bg-[#0057FF] hover:bg-[#0046D5] text-white text-base font-semibold cursor-pointer shadow-sm shadow-[#0057FF]/20 transition-colors duration-200">
        {loading ? "Sending..." : <><Send className="w-4 h-4 mr-2" />Request demo or send message</>}
      </Button>
    </form>
  );
}
