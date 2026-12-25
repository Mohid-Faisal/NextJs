"use client";

import { createElement, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { useApiQuery } from "@/hooks";

export interface SaasOrgPlanSummary {
  code: string;
  name: string;
  priceMonthlyUsd?: number;
  trialDays?: number;
}

export interface SaasOrganization {
  id: number;
  name: string;
  slug: string;
  status: string;
  currency: string;
  createdAt: string;
  memberCount: number;
  ownerEmail?: string | null;
  memberEmails?: string[];
  shipmentCount: number;
  plan: SaasOrgPlanSummary | null;
  subscriptionStatus: string | null;
  currentPeriodEnd?: string | null;
  trialEndsAt?: string | null;
  paymentProofs?: Array<{ amount: number; status: string; createdAt: string }>;
}

export interface SaasPaymentProofRecord {
  id: number;
  organizationId?: number;
  planId?: number;
  amount: number;
  currency?: string;
  amountPkr?: number;
  method?: string;
  referenceId?: string;
  receiptUrl?: string | null;
  status: string;
  notes?: string | null;
  createdAt: string;
  organization: { id?: number; name: string; slug?: string; status?: string };
  plan: { id?: number; name: string; code?: string; priceMonthlyUsd?: number };
}

export interface SaasDashboardStats {
  currency?: string;
  revenueThisMonth: number;
  revenueThisYear: number;
  activeSubsCount: number;
  gracePeriodCount: number;
  readOnlyCount: number;
  noSubCount: number;
  expiredTrialsCount?: number;
  chartData: Array<{ name: string; revenue: number }>;
  transactions: Array<{ id: number; organizationName: string; planName: string; amount: number; createdAt: string }>;
}

export interface SaasOrgsResponse {
  success?: boolean;
  organizations: SaasOrganization[];
  stats?: SaasDashboardStats | null;
  paymentProofs?: SaasPaymentProofRecord[];
}

export interface SaasPlanFeatures {
  isActive?: boolean; trialDays?: number; gracePeriodDays?: number;
  accounts?: boolean; bulkUpload?: boolean; map?: boolean; analytics?: boolean;
  activityLogs?: boolean; customersPage?: boolean; vendorsPage?: boolean; recipientsPage?: boolean;
  annualPrice?: number; quarterlyPrice?: number | null; semiannualPrice?: number | null;
  yearlyDiscountPercent?: number; maxBranches?: number; currency?: string;
  description?: string; featuresList?: string[]; sortOrder?: number;
  additionalLimits?: Record<string, string | number>;
  [key: string]: unknown;
}

export interface SaasPlan {
  id: number; code: string; name: string; priceMonthlyUsd: number;
  maxUsers: number; maxShipmentsPerMonth: number;
  features: SaasPlanFeatures | null;
  _count?: { subscriptions: number };
}

const EMPTY_ORGS: SaasOrganization[] = [];
const EMPTY_PROOFS: SaasPaymentProofRecord[] = [];

export function useSaasOrgs() {
  const query = useApiQuery<SaasOrgsResponse>("/api/saas/organizations", undefined, { toastError: true });
  return {
    organizations: query.data?.organizations ?? EMPTY_ORGS,
    stats: query.data?.stats ?? null,
    paymentProofs: query.data?.paymentProofs ?? EMPTY_PROOFS,
    loading: query.loading,
    refreshing: query.refreshing,
    forbidden: query.status === 401 || query.status === 403,
    refetch: query.refetch,
  };
}

export async function saasJsonRequest<T = Record<string, unknown>>(
  url: string,
  method: "POST" | "PUT" | "PATCH" | "DELETE",
  body?: unknown,
  fallbackError = "Request failed"
): Promise<T | null> {
  try {
    const res = await fetch(url, {
      method,
      ...(body !== undefined ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || data.message || fallbackError);
    return data as T;
  } catch (err) {
    toast.error(err instanceof Error ? err.message : fallbackError);
    return null;
  }
}

export function useSaasOrgMutations(onUpdated?: () => void) {
  const [pendingId, setPendingId] = useState<number | null>(null);

  const updateStatus = async (org: SaasOrganization, status: string) => {
    const verb = status === "suspended" ? "Suspend" : "Activate";
    if (!window.confirm(`${verb} "${org.name}"?`)) return false;
    setPendingId(org.id);
    const data = await saasJsonRequest(`/api/saas/organizations/${org.id}`, "PATCH", { status }, "Update failed");
    setPendingId(null);
    if (!data) return false;
    toast.success(`${org.name} ${status === "suspended" ? "suspended" : "activated"}`);
    window.dispatchEvent(new Event("saas-alerts-updated"));
    onUpdated?.();
    return true;
  };

  const markPaid = async (org: SaasOrganization) => {
    const input = window.prompt(`Mark "${org.name}" as paid for how many months?`, "1");
    if (input === null) return false;
    const months = parseInt(input, 10);
    if (Number.isNaN(months) || months <= 0) return toast.error("Enter a valid number of months"), false;
    setPendingId(org.id);
    const data = await saasJsonRequest(`/api/saas/organizations/${org.id}/billing`, "POST", { months }, "Mark paid failed");
    setPendingId(null);
    if (!data) return false;
    toast.success(`${org.name} marked paid for ${months} month(s)`);
    window.dispatchEvent(new Event("saas-alerts-updated"));
    onUpdated?.();
    return true;
  };

  return { pendingId, updateStatus, markPaid };
}

export function SaasIconBadge({ tone, children }: { tone: "rose" | "indigo" | "blue" | "emerald" | "orange" | "violet" | "amber"; children: ReactNode }) {
  const map = {
    rose: "bg-rose-50 dark:bg-rose-950/40 border-rose-200/70 dark:border-rose-900/60 text-rose-500",
    indigo: "bg-indigo-50 dark:bg-indigo-950/40 border-indigo-200/70 dark:border-indigo-900/60 text-indigo-500",
    blue: "bg-blue-50 dark:bg-blue-950/40 border-blue-200/70 dark:border-blue-900/60 text-blue-500",
    emerald: "bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200/70 dark:border-emerald-900/60 text-emerald-500",
    orange: "bg-orange-50 dark:bg-orange-950/40 border-orange-200/70 dark:border-orange-900/60 text-orange-500",
    violet: "bg-violet-50 dark:bg-violet-950/40 border-violet-200/70 dark:border-violet-900/60 text-violet-500",
    amber: "bg-amber-50 dark:bg-amber-950/40 border-amber-200/70 dark:border-amber-900/60 text-amber-500",
  };
  return createElement(
    "div",
    { className: `w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${map[tone]}` },
    children
  );
}

export function saasStatusVariant(status: string): "default" | "secondary" | "destructive" | "outline" {
  if (status === "active" || status === "paid" || status === "approved") return "default";
  if (status === "trial" || status === "trialing" || status === "open" || status === "pending") return "secondary";
  if (["suspended", "expired", "canceled", "void", "rejected"].includes(status)) return "destructive";
  return "outline";
}

export function formatPlanPrice(amount: number, currency = "PKR"): string {
  const code = (currency || "PKR").toUpperCase();
  if (code === "USD") return `$${amount.toFixed(2)}`;
  if (code === "EUR") return `€${amount.toFixed(2)}`;
  if (code === "GBP") return `£${amount.toFixed(2)}`;
  return `${code} ${amount.toLocaleString()}`;
}

export function computePlanAnnualSummary(plan: SaasPlan) {
  const f = plan.features ?? {};
  const currency = f.currency || "PKR";
  const discountPercent =
    f.yearlyDiscountPercent !== undefined
      ? Number(f.yearlyDiscountPercent)
      : f.annualPrice !== undefined && plan.priceMonthlyUsd > 0
        ? Math.round((1 - f.annualPrice / (plan.priceMonthlyUsd * 12)) * 100)
        : 20;
  const annualPrice = f.annualPrice ?? plan.priceMonthlyUsd * 12 * (1 - discountPercent / 100);
  return { currency, discountPercent, annualPrice };
}

export function formatPaymentMethod(method: string): string {
  const labels: Record<string, string> = {
    BANK_TRANSFER: "Bank Transfer", EASYPAISA: "Easypaisa", JAZZCASH: "JazzCash", SADAPAY: "SadaPay", CASH: "Cash",
  };
  return labels[method] ?? method;
}
