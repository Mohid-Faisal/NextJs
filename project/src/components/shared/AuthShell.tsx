"use client";

import Link from "next/link";
import { useState, type ComponentType, type ReactNode } from "react";
import { motion } from "framer-motion";
import { FaEye, FaEyeSlash } from "react-icons/fa";
import { FcGoogle } from "react-icons/fc";
import { Check, Loader2, Lock, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { BackCloseButton } from "@/components/ui/back-close-button";
import { syncPlanFeaturesList } from "@/lib/planFeatures";

export type PasswordStrength = "strong" | "medium" | "weak";

export function getPasswordStrength(password: string): PasswordStrength {
  if (/^(?=.*[a-zA-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]{8,}$/.test(password)) return "strong";
  if (/^(?=.*[a-zA-Z])(?=.*\d)[A-Za-z\d]{6,}$/.test(password)) return "medium";
  return "weak";
}

export function BrandLogoLink() {
  return (
    <Link href="/" aria-label="Proxima Smart Solutions Home">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/SaaS-Logo.png" alt="Proxima Smart Solutions (PSS) Logo" className="h-20 w-auto object-contain" />
    </Link>
  );
}

export function AuthShell({
  children,
  topLeft,
  showTopLeftLogo = true,
  showFooter = true,
  background,
  containerClassName = "min-h-screen w-full flex flex-col items-center justify-center px-4 py-16 relative bg-[#F4F5F9] dark:bg-zinc-950 transition-colors duration-500",
}: {
  children: ReactNode;
  topLeft?: ReactNode;
  showTopLeftLogo?: boolean;
  showFooter?: boolean;
  background?: ReactNode;
  containerClassName?: string;
}) {
  return (
    <div className={containerClassName}>
      {showTopLeftLogo && (
        <div className="absolute top-8 left-8 z-20 select-none hidden sm:block">{topLeft ?? <BrandLogoLink />}</div>
      )}
      <div className="absolute top-6 right-6 z-20 flex items-center gap-2.5">
        <ThemeToggle />
        <BackCloseButton />
      </div>
      {background}
      {children}
      {showFooter && (
        <p className="mt-8 sm:mt-0 sm:absolute sm:bottom-6 sm:left-8 text-left w-full sm:w-auto text-xs text-slate-400 dark:text-zinc-500 z-10 pr-16 sm:pr-0">
          © {new Date().getFullYear()} Proxima Smart Solutions (PSS). All rights reserved.
        </p>
      )}
    </div>
  );
}

export function AuthCardFrame({
  title,
  googleLabel,
  onGoogleClick,
  children,
}: {
  title: string;
  googleLabel: string;
  onGoogleClick: () => void;
  children: ReactNode;
}) {
  return (
    <AuthShell>
      <motion.div
        className="w-full max-w-[500px] relative z-10"
        initial={{ opacity: 0, y: 30 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6 }}
      >
        <Card className="bg-white dark:bg-zinc-900 border border-gray-200/50 dark:border-zinc-800 shadow-[0_8px_30px_rgb(0,0,0,0.04)] rounded-2xl overflow-hidden w-full">
          <CardContent className="p-8 sm:p-10 space-y-6">
            <div className="sm:hidden flex justify-center mb-2"><BrandLogoLink /></div>
            <h1 className="text-3xl font-extrabold text-[#1d1b26] dark:text-white text-center mb-6">{title}</h1>
            <Button
              variant="outline"
              type="button"
              onClick={onGoogleClick}
              aria-label={googleLabel}
              className="w-full h-11 border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 rounded-xl hover:bg-slate-50 dark:hover:bg-zinc-900 flex items-center justify-center transition-all cursor-pointer"
            >
              <FcGoogle size={25} />
            </Button>
            <div className="relative my-6">
              <div className="absolute inset-0 flex items-center"><div className="w-full border-t border-gray-200 dark:border-zinc-800" /></div>
              <div className="relative flex justify-center text-xs uppercase">
                <span className="bg-white dark:bg-zinc-900 px-4 text-slate-400">or</span>
              </div>
            </div>
            {children}
          </CardContent>
        </Card>
      </motion.div>
    </AuthShell>
  );
}

export function IconInputField({
  id,
  name,
  label,
  value,
  onChange,
  placeholder,
  type = "text",
  icon: Icon,
}: {
  id: string;
  name: string;
  label: string;
  value: string;
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  placeholder: string;
  type?: string;
  icon: ComponentType<{ className?: string }>;
}) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id} className="text-xs font-semibold text-slate-500 dark:text-slate-400">{label}</Label>
      <div className="relative group">
        <Icon className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 group-focus-within:text-indigo-500 transition-colors" />
        <Input
          id={id}
          name={name}
          type={type}
          value={value}
          onChange={onChange}
          placeholder={placeholder}
          className="pl-9 h-11 bg-white/50 dark:bg-slate-950/40 border-slate-200 dark:border-zinc-800 focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500/25 rounded-xl transition-all text-sm"
        />
      </div>
    </div>
  );
}

export function PasswordInputWithStrength({
  id,
  name,
  label,
  value,
  onChange,
  placeholder = "••••••••",
  withIcon = true,
  labelClassName = "text-xs font-semibold text-slate-500 dark:text-slate-400",
  inputClassName = "pl-9 pr-10 h-11 bg-white/50 dark:bg-slate-950/40 border-slate-200 dark:border-zinc-800 focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500/25 rounded-xl transition-all text-sm",
  showStrength = false,
  showHints = false,
  compactStrength = true,
}: {
  id: string;
  name: string;
  label: string;
  value: string;
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  placeholder?: string;
  withIcon?: boolean;
  labelClassName?: string;
  inputClassName?: string;
  showStrength?: boolean;
  showHints?: boolean;
  compactStrength?: boolean;
}) {
  const [visible, setVisible] = useState(false);
  const strength = getPasswordStrength(value);
  const tones = {
    strong: [compactStrength ? "bg-green-500" : "bg-green-600", "text-green-600 dark:text-green-400", "100%"],
    medium: [compactStrength ? "bg-amber-500" : "bg-yellow-500", compactStrength ? "text-amber-500" : "text-yellow-500", "66%"],
    weak: [compactStrength ? "bg-rose-500" : "bg-red-500", compactStrength ? "text-rose-500" : "text-red-500", "33%"],
  }[strength];

  return (
    <div className="space-y-2">
      <Label htmlFor={id} className={labelClassName}>{label}</Label>
      <div className="relative group">
        {withIcon && (
          <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 group-focus-within:text-indigo-500 transition-colors" />
        )}
        <Input id={id} name={name} type={visible ? "text" : "password"} value={value} onChange={onChange} placeholder={placeholder} className={inputClassName} />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? "Hide password" : "Show password"}
          className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors focus:outline-none"
        >
          {visible ? <FaEyeSlash size={16} /> : <FaEye size={16} />}
        </button>
      </div>
      {showStrength && value && (
        <div className="space-y-1.5 pt-1">
          <div className={`${compactStrength ? "h-1.5 bg-slate-100 dark:bg-slate-800" : "h-2 bg-gray-200"} w-full rounded-full overflow-hidden`}>
            <motion.div className={`h-full ${tones[0]}`} initial={{ width: 0 }} animate={{ width: tones[2] }} transition={{ duration: 0.4 }} />
          </div>
          <p className={`${compactStrength ? "text-[10px] font-bold uppercase tracking-wider" : "text-sm font-medium"} ${tones[1]}`}>
            {compactStrength ? `Strength: ${strength}` : `Password strength: ${strength}`}
          </p>
          {showHints && (
            <ul className="text-xs text-muted-foreground list-disc ml-4 space-y-1">
              <li>Minimum 8 characters</li>
              <li>At least one letter and one number</li>
              <li>Include a special character (for strong password)</li>
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

export interface SignupPlanRecord {
  id: number;
  code: string;
  name: string;
  priceMonthlyUsd: number;
  maxUsers: number;
  maxShipmentsPerMonth: number;
  features?: Record<string, unknown> | null;
}

export function formatSignupAmount(amount: number, currency: string): string {
  if (currency === "USD") return `$${amount.toFixed(2)}`;
  if (currency === "EUR") return `€${amount.toFixed(2)}`;
  if (currency === "GBP") return `£${amount.toFixed(2)}`;
  return `${currency} ${Math.round(amount).toLocaleString()}`;
}

export function getPlanPricingMeta(plan: SignupPlanRecord) {
  const f = (plan.features ?? {}) as Record<string, unknown>;
  const currency = typeof f.currency === "string" && f.currency ? f.currency : "PKR";
  const rawAnnual = typeof f.annualPrice === "number" ? f.annualPrice : undefined;
  const discountPercent =
    f.yearlyDiscountPercent !== undefined
      ? parseFloat(String(f.yearlyDiscountPercent))
      : rawAnnual && plan.priceMonthlyUsd > 0
        ? Math.round((1 - rawAnnual / (plan.priceMonthlyUsd * 12)) * 100)
        : 20;
  return { currency, discountPercent, annualPrice: rawAnnual ?? plan.priceMonthlyUsd * 12 * (1 - discountPercent / 100) };
}

export function getPlanChecklist(plan: SignupPlanRecord): string[] {
  const f = (plan.features ?? {}) as Record<string, unknown>;
  if (Array.isArray(f.featuresList) && f.featuresList.length > 0) {
    const maxBranchesRaw = Number(f.maxBranches);
    return syncPlanFeaturesList(f.featuresList as string[], {
      maxShipmentsPerMonth: plan.maxShipmentsPerMonth,
      maxUsers: plan.maxUsers,
      maxBranches: Number.isFinite(maxBranchesRaw) && maxBranchesRaw > 0 ? maxBranchesRaw : undefined,
    });
  }
  const s = plan.maxShipmentsPerMonth ?? 100;
  const u = plan.maxUsers ?? 1;
  const extras: Record<string, string[]> = {
    starter: [`${u} user limit`, "1 branch limit", "All core features", "Excludes Remote Area & Finances"],
    growth: [`${u} users limit`, "3 branches limit", "Remote Area Lookup included", "Excludes Finances"],
    pro: [`${u} users limit`, "5 branches limit", "Remote Area Lookup included", "Finances & Reports included", "All features enabled"],
    "pro-plus": [`${u} users limit`, "5 branches limit", "Remote Area Lookup included", "Finances & Reports included", "All features enabled"],
  };
  return [`${s} shipments/month`, ...(extras[plan.code] ?? [`${u} users limit`])];
}

export function SignupPlanCard({
  name, description, priceLabel, intervalLabel, subPrice, checklist, ctaLabel, highlighted = false, loading, onSelect,
}: {
  name: string; description: string; priceLabel: string; intervalLabel: string; subPrice?: ReactNode;
  checklist: string[]; ctaLabel: string; highlighted?: boolean; loading: boolean; onSelect: () => void;
}) {
  return (
    <Card
      className={`relative flex flex-col justify-between p-5 transition-all duration-300 w-full sm:w-[230px] md:w-[245px] xl:w-auto xl:flex-1 xl:max-w-[270px] rounded-2xl bg-slate-50/50 dark:bg-slate-950/45 backdrop-blur-md ${
        highlighted
          ? "border-2 border-indigo-600 dark:border-indigo-500 shadow-xl"
          : "border border-slate-200 dark:border-slate-800 shadow-[0_10px_30px_rgba(0,0,0,0.04)] hover:border-indigo-500/50 dark:hover:border-indigo-500/30 hover:shadow-[0_15px_35px_rgba(99,102,241,0.08)]"
      }`}
    >
      {highlighted && (
        <div className="absolute top-0 left-1/2 -translate-x-1/2 -translate-y-1/2 bg-gradient-to-r from-indigo-500 to-purple-600 text-white text-[10px] font-bold px-3.5 py-1.5 rounded-full uppercase flex items-center gap-1 shadow-md shadow-indigo-500/10">
          <Sparkles className="w-3 h-3 fill-white" /> Popular
        </div>
      )}
      <div className="space-y-3 flex-1 flex flex-col">
        <div>
          <h3 className="font-extrabold text-base text-gray-900 dark:text-white capitalize">{name}</h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 min-h-[28px] leading-normal">{description}</p>
        </div>
        <div className="pt-2">
          <div className="flex items-baseline gap-0.5">
            <span className="text-3xl font-extrabold text-slate-900 dark:text-white">{priceLabel}</span>
            <span className="text-xs text-muted-foreground font-semibold">{intervalLabel}</span>
          </div>
          {subPrice}
        </div>
        <hr className="border-slate-100 dark:border-slate-800/50 my-1" />
        <ul className="space-y-2 text-xs text-slate-600 dark:text-slate-400 flex-1 py-1">
          {checklist.map((item, idx) => (
            <li key={idx} className="flex items-start gap-2">
              <Check className="w-4 h-4 text-green-500 shrink-0 mt-0.5" />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      </div>
      <div className="pt-4">
        <Button
          onClick={onSelect}
          disabled={loading}
          className={`w-full py-3.5 rounded-xl font-bold transition-all cursor-pointer ${
            highlighted
              ? "bg-indigo-600 hover:bg-indigo-700 text-white shadow-md shadow-indigo-500/10"
              : "bg-slate-950 hover:bg-slate-800 text-white dark:bg-slate-100 dark:text-slate-950 dark:hover:bg-slate-200 shadow-xs"
          }`}
        >
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : ctaLabel}
        </Button>
      </div>
    </Card>
  );
}

export const MANUAL_PAYMENT_ACCOUNTS: Record<string, { label: string; value: string; accent?: boolean; mono?: boolean }[]> = {
  JAZZCASH: [
    { label: "Mobile Wallet:", value: "JazzCash" },
    { label: "Account Title:", value: "Zeeshan Ahmad Chaudhry" },
    { label: "Mobile Number:", value: "03008482321", accent: true },
  ],
  EASYPAISA: [
    { label: "Mobile Wallet:", value: "Easypaisa" },
    { label: "Account Title:", value: "Zeeshan Ahmad Chaudhry" },
    { label: "Mobile Number:", value: "03008482321", accent: true },
  ],
  BANK_TRANSFER: [
    { label: "Bank:", value: "Allied Bank Limited" },
    { label: "Account Name:", value: "Prompt Survey & Services (PSS)" },
    { label: "Account No:", value: "053000010010882520025", accent: true },
    { label: "IBAN:", value: "PK37ABPA0010010882520025", accent: true, mono: true },
  ],
};
