export type SaasOrgLike = {
  id: number;
  name?: string | null;
  slug?: string | null;
  status?: string | null;
  subscriptionStatus?: string | null;
  createdAt?: string | Date | null;
  trialEndsAt?: string | Date | null;
  currentPeriodEnd?: string | Date | null;
  plan?: {
    name?: string | null;
    code?: string | null;
    trialDays?: number | null;
    features?: unknown;
  } | null;
};

const DAY_MS = 24 * 60 * 60 * 1000;

export function isDemoOrg(org: SaasOrgLike): boolean {
  return (
    org.id === 1 ||
    org.slug === "pss-demo" ||
    Boolean(org.name?.toLowerCase().includes("demo"))
  );
}

export function isTrialOrg(org: SaasOrgLike): boolean {
  return (
    org.status === "trial" ||
    org.subscriptionStatus === "trialing" ||
    Boolean(org.plan?.name?.toLowerCase().includes("trial"))
  );
}

export function resolvePlanTrialDays(
  plan?: { code?: string | null; name?: string | null; trialDays?: number | null; features?: unknown } | null,
  fallback = 7
): number {
  if (typeof plan?.trialDays === "number" && Number.isFinite(plan.trialDays) && plan.trialDays > 0) {
    return Math.round(plan.trialDays);
  }
  let featuresObj: Record<string, unknown> | null = null;
  if (typeof plan?.features === "string") {
    try {
      const parsed = JSON.parse(plan.features);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        featuresObj = parsed as Record<string, unknown>;
      }
    } catch {
      featuresObj = null;
    }
  } else if (plan?.features && typeof plan.features === "object" && !Array.isArray(plan.features)) {
    featuresObj = plan.features as Record<string, unknown>;
  }
  const raw = Number(featuresObj?.trialDays);
  if (Number.isFinite(raw) && raw > 0) {
    return Math.round(raw);
  }
  return fallback;
}

export function getEffectiveExpiry(org: SaasOrgLike): Date | null {
  const trialOrg = isTrialOrg(org);
  const raw = trialOrg
    ? org.trialEndsAt ?? org.currentPeriodEnd
    : org.currentPeriodEnd ?? org.trialEndsAt;
  if (!raw) return null;
  const date = raw instanceof Date ? raw : new Date(raw);
  if (isNaN(date.getTime())) return null;

  // Legacy signups created before commit de54e6d had trialEndsAt saved as
  // createdAt + 14 days instead of the configured 7-day trial duration.
  if (trialOrg && org.createdAt) {
    const created = org.createdAt instanceof Date ? org.createdAt : new Date(org.createdAt);
    if (!isNaN(created.getTime())) {
      const trialDays = resolvePlanTrialDays(org.plan, 7);
      const diffDays = (date.getTime() - created.getTime()) / DAY_MS;
      if (trialDays === 7 && diffDays >= 13.5 && diffDays <= 14.5) {
        return new Date(created.getTime() + trialDays * DAY_MS);
      }
    }
  }

  return date;
}

export function isTrialExpired(org: SaasOrgLike, nowMs: number = Date.now()): boolean {
  if (isDemoOrg(org)) return false;
  if (org.status === "suspended") return false;
  if (!isTrialOrg(org)) return false;
  const expiry = getEffectiveExpiry(org);
  return expiry !== null && expiry.getTime() < nowMs;
}

export function isExpiringSoon(
  org: SaasOrgLike,
  days: number = 7,
  nowMs: number = Date.now()
): boolean {
  if (isDemoOrg(org)) return false;
  if (org.status === "suspended") return false;
  const isLive =
    org.status === "active" ||
    org.status === "trial" ||
    org.subscriptionStatus === "active" ||
    org.subscriptionStatus === "trialing";
  if (!isLive) return false;
  const expiry = getEffectiveExpiry(org);
  if (!expiry) return false;
  const expiryMs = expiry.getTime();
  return expiryMs >= nowMs && expiryMs <= nowMs + days * DAY_MS;
}
