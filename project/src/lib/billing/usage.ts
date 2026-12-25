import { prisma } from "@/lib/prisma";
import { getEffectiveExpiry, parsePlanFeatures } from "@/lib/planPricing";

export const DEFAULT_ORG_ID = 1;

export type PlanFeatures = {
  accounts?: boolean;
  bulkUpload?: boolean;
  stripePriceId?: string;
  unlimited?: boolean;
  [key: string]: unknown;
};

export type OrgPlan = {
  code: string;
  name: string;
  maxUsers: number;
  maxShipmentsPerMonth: number;
  features: PlanFeatures;
  subscriptionStatus: string | null;
  trialEndsAt: Date | null;
};

export type OrgUsage = {
  shipmentsThisMonth: number;
  members: number;
};

export type LimitCheck = {
  allowed: boolean;
  reason: "ok" | "limit_reached" | "trial_expired" | "subscription_inactive";
  message?: string;
  limit: number;
  used: number;
  planCode: string | null;
};

export function startOfMonth(d = new Date()): Date {
  return new Date(d.getFullYear(), d.getMonth(), 1, 0, 0, 0, 0);
}

export function isTrialActive(plan: OrgPlan | null): boolean {
  return Boolean(
    plan?.subscriptionStatus === "trialing" &&
    plan.trialEndsAt &&
    plan.trialEndsAt.getTime() >= Date.now()
  );
}

export function resolveMaxBranches(plan: OrgPlan | null): number {
  if (!plan) return 1;
  const raw = plan.features.maxBranches;
  const parsed = typeof raw === "number" ? raw : raw ? parseInt(String(raw), 10) : 0;
  if (parsed > 0) return parsed;
  if (plan.code === "starter") return 1;
  if (plan.code === "growth" || plan.code === "basic") return 3;
  return 5;
}

export async function getOrgPlan(organizationId: number): Promise<OrgPlan | null> {
  const org = await prisma.organization.findUnique({
    where: { id: organizationId },
    select: {
      id: true, name: true, slug: true, status: true, createdAt: true,
      subscription: {
        select: {
          status: true, trialEndsAt: true, currentPeriodEnd: true,
          plan: { select: { code: true, name: true, maxUsers: true, maxShipmentsPerMonth: true, features: true } },
        },
      },
    },
  });
  if (!org?.subscription?.plan) return null;
  const sub = org.subscription;
  const effectiveExpiry = getEffectiveExpiry({
    id: org.id, name: org.name, slug: org.slug, status: org.status, createdAt: org.createdAt,
    subscriptionStatus: sub.status, trialEndsAt: sub.trialEndsAt, currentPeriodEnd: sub.currentPeriodEnd,
    plan: { code: sub.plan.code, name: sub.plan.name, features: sub.plan.features },
  });
  return {
    code: sub.plan.code,
    name: sub.plan.name,
    maxUsers: sub.plan.maxUsers,
    maxShipmentsPerMonth: sub.plan.maxShipmentsPerMonth,
    features: parsePlanFeatures(sub.plan.features) as PlanFeatures,
    subscriptionStatus: sub.status,
    trialEndsAt: sub.status === "trialing" ? (effectiveExpiry ?? sub.trialEndsAt) : sub.trialEndsAt,
  };
}

export async function getOrgUsage(organizationId: number): Promise<OrgUsage> {
  const [shipmentsThisMonth, members] = await Promise.all([
    prisma.shipment.count({ where: { organizationId, createdAt: { gte: startOfMonth() } } }),
    prisma.organizationMember.count({ where: { organizationId } }),
  ]);
  return { shipmentsThisMonth, members };
}

const UNLIMITED_OK = (planCode: string | null = null): LimitCheck => ({
  allowed: true, reason: "ok", limit: -1, used: 0, planCode,
});

export async function checkShipmentLimit(organizationId: number): Promise<LimitCheck> {
  if (organizationId === DEFAULT_ORG_ID) return UNLIMITED_OK();
  const plan = await getOrgPlan(organizationId);
  if (!plan) return UNLIMITED_OK();
  if (isTrialActive(plan)) return UNLIMITED_OK(plan.code);

  if (plan.subscriptionStatus === "past_due" || plan.subscriptionStatus === "canceled") {
    return {
      allowed: false, reason: "subscription_inactive",
      message: "Your subscription is inactive. Please update billing to continue creating shipments.",
      limit: plan.maxShipmentsPerMonth, used: 0, planCode: plan.code,
    };
  }
  if (plan.subscriptionStatus === "trialing" && plan.trialEndsAt && plan.trialEndsAt.getTime() < Date.now()) {
    return {
      allowed: false, reason: "trial_expired",
      message: "Your free trial has ended. Choose a plan to keep creating shipments.",
      limit: plan.maxShipmentsPerMonth, used: 0, planCode: plan.code,
    };
  }
  if (plan.features.unlimited === true || plan.maxShipmentsPerMonth <= 0) return UNLIMITED_OK(plan.code);

  const used = await prisma.shipment.count({ where: { organizationId, createdAt: { gte: startOfMonth() } } });
  if (used >= plan.maxShipmentsPerMonth) {
    return {
      allowed: false, reason: "limit_reached",
      message: `You've reached your plan limit of ${plan.maxShipmentsPerMonth} shipments this month. Upgrade to add more.`,
      limit: plan.maxShipmentsPerMonth, used, planCode: plan.code,
    };
  }
  return { allowed: true, reason: "ok", limit: plan.maxShipmentsPerMonth, used, planCode: plan.code };
}

export async function checkBranchLimit(organizationId: number): Promise<LimitCheck> {
  if (organizationId === DEFAULT_ORG_ID) return UNLIMITED_OK();
  const plan = await getOrgPlan(organizationId);
  if (!plan) return UNLIMITED_OK();
  if (isTrialActive(plan)) return UNLIMITED_OK(plan.code);

  const maxBranches = resolveMaxBranches(plan);
  const [offices, agencies] = await Promise.all([
    prisma.office.count({ where: { organizationId } }),
    prisma.agency.count({ where: { organizationId } }),
  ]);
  const used = offices + agencies;
  if (used >= maxBranches) {
    return {
      allowed: false, reason: "limit_reached",
      message: `You've reached your plan limit of ${maxBranches} branches. Upgrade your plan to add more.`,
      limit: maxBranches, used, planCode: plan.code,
    };
  }
  return { allowed: true, reason: "ok", limit: maxBranches, used, planCode: plan.code };
}

export async function checkMemberLimit(
  organizationId: number
): Promise<{ exceeded: boolean; maxUsers: number; currentMembers: number; planName: string }> {
  const plan = await getOrgPlan(organizationId);
  if (!plan || isTrialActive(plan) || plan.features.unlimited === true || plan.maxUsers <= 0) {
    return { exceeded: false, maxUsers: plan?.maxUsers ?? -1, currentMembers: 0, planName: plan?.name ?? "" };
  }
  const { members } = await getOrgUsage(organizationId);
  return { exceeded: members >= plan.maxUsers, maxUsers: plan.maxUsers, currentMembers: members, planName: plan.name };
}

export function planHasFeature(plan: OrgPlan | null, key: keyof PlanFeatures): boolean {
  return Boolean(plan?.features?.[key]);
}
