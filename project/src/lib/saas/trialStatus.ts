export type SaasOrgLike = {
  id: number;
  name?: string | null;
  slug?: string | null;
  status?: string | null;
  subscriptionStatus?: string | null;
  trialEndsAt?: string | Date | null;
  currentPeriodEnd?: string | Date | null;
  plan?: { name?: string | null; code?: string | null } | null;
};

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

export function getEffectiveExpiry(org: SaasOrgLike): Date | null {
  const raw = isTrialOrg(org)
    ? org.trialEndsAt ?? org.currentPeriodEnd
    : org.currentPeriodEnd ?? org.trialEndsAt;
  if (!raw) return null;
  const date = raw instanceof Date ? raw : new Date(raw);
  return isNaN(date.getTime()) ? null : date;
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
  return expiryMs >= nowMs && expiryMs <= nowMs + days * 24 * 60 * 60 * 1000;
}
