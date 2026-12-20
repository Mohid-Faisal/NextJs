import crypto from "node:crypto";
import { prisma } from "@/lib/prisma";
import { defaultAccounts } from "@/lib/accounts/defaultAccounts";

export type SafepayEnvironment = "sandbox" | "production";

export type SafepayConfig = {
  environment: SafepayEnvironment;
  apiKey: string;
  v1Secret: string;
  webhookSecret: string;
  apiBaseUrl: string;
  checkoutBaseUrl: string;
};

/** Thrown when card checkout cannot accept payments right now (e.g. pending onboarding). */
export class SafepayUnavailableError extends Error {
  code = "SAFEPAY_UNAVAILABLE" as const;
  constructor(message = "Card payments are currently unavailable. Please choose JazzCash, Easypaisa, Bank Transfer, or Cash.") {
    super(message);
    this.name = "SafepayUnavailableError";
  }
}

type AvailabilityCache = {
  available: boolean;
  reason: string | null;
  expiresAt: number;
};

let availabilityCache: AvailabilityCache | null = null;
const AVAILABILITY_CACHE_TTL_MS = 5 * 60 * 1000;

export function invalidateSafepayAvailabilityCache(): void {
  availabilityCache = null;
}

/**
 * Lightweight cached probe to check whether Safepay is configured AND allowed
 * to accept requests (returns false while merchant onboarding is pending).
 */
export async function checkSafepayAvailability(): Promise<{
  available: boolean;
  reason: string | null;
}> {
  if (process.env.SAFEPAY_CARD_ENABLED?.toLowerCase().trim() === "false") {
    return {
      available: false,
      reason: "Card payments are temporarily unavailable. Please choose another payment method.",
    };
  }

  const config = getSafepayConfig();
  if (!config || !config.v1Secret) {
    return {
      available: false,
      reason: "Card payments are not enabled yet. Please choose another payment method.",
    };
  }

  const now = Date.now();
  if (availabilityCache && availabilityCache.expiresAt > now) {
    return { available: availabilityCache.available, reason: availabilityCache.reason };
  }

  let available = false;
  let reason: string | null = "Card payments are temporarily unavailable while verification is in progress.";

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    const res = await fetch(`${config.apiBaseUrl}/client/passport/v1/token`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-SFPY-MERCHANT-SECRET": config.v1Secret,
      },
      body: JSON.stringify({}),
      signal: controller.signal,
      cache: "no-store",
    });
    clearTimeout(timer);

    if (res.ok) {
      available = true;
      reason = null;
    } else {
      console.warn(`[safepay] Availability probe returned HTTP ${res.status}`);
    }
  } catch (err) {
    console.warn("[safepay] Availability probe failed:", err instanceof Error ? err.message : err);
  }

  availabilityCache = {
    available,
    reason,
    expiresAt: now + AVAILABILITY_CACHE_TTL_MS,
  };
  return { available, reason };
}

/**
 * Load Safepay configuration from environment variables.
 * Returns null if SAFEPAY_API_KEY is not configured.
 */
export function getSafepayConfig(): SafepayConfig | null {
  const apiKey = process.env.SAFEPAY_API_KEY?.trim();
  if (!apiKey) return null;

  const envRaw = (process.env.SAFEPAY_ENVIRONMENT || "sandbox").toLowerCase().trim();
  const environment: SafepayEnvironment = envRaw === "production" ? "production" : "sandbox";

  return {
    environment,
    apiKey,
    v1Secret: (process.env.SAFEPAY_V1_SECRET || "").trim(),
    webhookSecret: (process.env.SAFEPAY_WEBHOOK_SECRET || "").trim(),
    apiBaseUrl:
      environment === "production"
        ? "https://api.getsafepay.com"
        : "https://sandbox.api.getsafepay.com",
    checkoutBaseUrl:
      environment === "production"
        ? "https://getsafepay.com/embedded/"
        : "https://sandbox.api.getsafepay.com/embedded/",
  };
}

export function isSafepayConfigured(): boolean {
  return getSafepayConfig() !== null;
}

/** Compute the PKR amount to charge for a plan and billing cycle. */
export function calculatePlanAmountPkr(
  plan: { priceMonthlyUsd: unknown; features: unknown },
  billingCycle: string
): { amountPkr: number; normalizedCycle: "monthly" | "yearly" } {
  const isYearly = billingCycle === "yearly" || billingCycle === "annually";
  const normalizedCycle: "monthly" | "yearly" = isYearly ? "yearly" : "monthly";

  let featuresObj: Record<string, unknown> = {};
  if (typeof plan.features === "string") {
    try {
      featuresObj = JSON.parse(plan.features);
    } catch {
      featuresObj = {};
    }
  } else if (plan.features && typeof plan.features === "object") {
    featuresObj = plan.features as Record<string, unknown>;
  }

  const rawDiscount = featuresObj.yearlyDiscountPercent;
  const discountPercent =
    rawDiscount !== undefined && Number.isFinite(Number(rawDiscount))
      ? Number(rawDiscount)
      : 20;

  // Base plan prices in the database are stored in PKR (field name is historical).
  const monthlyPkr = Number(plan.priceMonthlyUsd) || 0;
  const rawAnnual = featuresObj.annualPrice;
  const annualPkr =
    rawAnnual !== undefined && Number.isFinite(Number(rawAnnual))
      ? Number(rawAnnual)
      : monthlyPkr * 12 * (1 - discountPercent / 100);

  const amountPkr = Math.round((isYearly ? annualPkr : monthlyPkr) * 100) / 100;
  return { amountPkr, normalizedCycle };
}

/**
 * Create a Safepay payment tracker, persist a pending PaymentProof record
 * (so verification never trusts client-supplied data), and return the hosted
 * checkout redirect URL.
 */
export async function createSafepayCheckoutSession(opts: {
  config: SafepayConfig;
  plan: {
    id: number;
    code: string;
    name: string;
    priceMonthlyUsd: unknown;
    features: unknown;
  };
  billingCycle: string;
  organizationId: number;
  redirectUrl: string;
  cancelUrl: string;
}): Promise<{ url: string; tracker: string; orderId: string; amount: number; currency: string }> {
  const { config, plan, organizationId } = opts;
  const { amountPkr, normalizedCycle } = calculatePlanAmountPkr(plan, opts.billingCycle);

  if (!Number.isFinite(amountPkr) || amountPkr <= 0) {
    throw new Error("Invalid plan amount for Safepay checkout");
  }

  if (!config.v1Secret) {
    throw new Error("SAFEPAY_V1_SECRET is missing.");
  }

  const orderId = `PSS-${organizationId}-${plan.code}-${normalizedCycle}-${Date.now()}`;
  const amountMinor = Math.round(amountPkr * 100); // Safepay v3 expects amount in paisas (lowest currency unit)

  // Step 1: Create Payments 2.0 session (tracker)
  const sessionRes = await fetch(`${config.apiBaseUrl}/order/payments/v3/`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-SFPY-MERCHANT-SECRET": config.v1Secret,
    },
    body: JSON.stringify({
      merchant_api_key: config.apiKey,
      intent: "CYBERSOURCE",
      mode: "payment",
      currency: "PKR",
      amount: amountMinor,
    }),
  });

  const sessionPayload = await sessionRes.json().catch(() => null);
  const tracker: string | undefined =
    sessionPayload?.data?.tracker?.token ||
    sessionPayload?.data?.token ||
    sessionPayload?.token;

  if (!sessionRes.ok || !tracker) {
    const errors: string[] = Array.isArray(sessionPayload?.status?.errors)
      ? sessionPayload.status.errors
      : [];
    const detail = errors.join(", ") || sessionPayload?.message || `HTTP ${sessionRes.status}`;
    if (
      sessionRes.status === 401 ||
      detail.toLowerCase().includes("client not permitted")
    ) {
      invalidateSafepayAvailabilityCache();
      console.error(`[safepay] Session init unauthorized (${sessionRes.status}): ${detail}`);
      throw new SafepayUnavailableError(
        "Card payments are temporarily unavailable. Please choose JazzCash, Easypaisa, Bank Transfer, or Cash."
      );
    }
    throw new Error(`Safepay session init failed: ${detail}`);
  }

  // Step 2: Generate short-lived Time-Based Token (TBT / Passport)
  const passportRes = await fetch(`${config.apiBaseUrl}/client/passport/v1/token`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-SFPY-MERCHANT-SECRET": config.v1Secret,
    },
    body: JSON.stringify({}),
  });

  const passportPayload = await passportRes.json().catch(() => null);
  const tbt: string | undefined =
    typeof passportPayload?.data === "string"
      ? passportPayload.data
      : passportPayload?.data?.token;

  if (!passportRes.ok || !tbt) {
    const detail =
      (Array.isArray(passportPayload?.status?.errors)
        ? passportPayload.status.errors.join(", ")
        : "") || `HTTP ${passportRes.status}`;
    throw new Error(`Safepay passport token failed: ${detail}`);
  }

  // Record a pending PaymentProof keyed by the Safepay tracker token.
  // Activation reads organizationId, planId, and billingCycle from this row.
  await prisma.paymentProof.create({
    data: {
      organizationId,
      planId: plan.id,
      amount: amountPkr,
      currency: "PKR",
      method: "SAFEPAY",
      referenceId: tracker,
      status: "pending",
      notes: JSON.stringify({ orderId, billingCycle: normalizedCycle }),
    },
  });

  const params = new URLSearchParams({
    env: config.environment,
    tracker,
    tbt,
    source: "hosted",
    order_id: orderId,
    redirect_url: opts.redirectUrl,
    cancel_url: opts.cancelUrl,
    webhooks: "true",
  });

  return {
    url: `${config.checkoutBaseUrl}?${params.toString()}`,
    tracker,
    orderId,
    amount: amountPkr,
    currency: "PKR",
  };
}

function safeCompareHex(a: string, b: string): boolean {
  const bufA = Buffer.from(a.trim().toLowerCase(), "utf8");
  const bufB = Buffer.from(b.trim().toLowerCase(), "utf8");
  if (bufA.length === 0 || bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Verify Safepay's redirect signature: HMAC-SHA256(tracker, SAFEPAY_V1_SECRET).
 */
export function verifySafepayRedirectSignature(tracker: string, signature: string): boolean {
  const config = getSafepayConfig();
  if (!config?.v1Secret || !tracker || !signature) return false;
  const expected = crypto
    .createHmac("sha256", config.v1Secret)
    .update(tracker, "utf8")
    .digest("hex");
  return safeCompareHex(signature, expected);
}

/**
 * Verify Safepay's webhook signature header (X-SFPY-SIGNATURE):
 * HMAC-SHA512(rawBody, SAFEPAY_WEBHOOK_SECRET).
 */
export function verifySafepayWebhookSignature(rawBody: string, signatureHeader: string): boolean {
  const config = getSafepayConfig();
  if (!config?.webhookSecret || !signatureHeader) return false;
  const expected = crypto
    .createHmac("sha512", config.webhookSecret)
    .update(rawBody, "utf8")
    .digest("hex");
  return safeCompareHex(signatureHeader, expected);
}

/**
 * Idempotently activate an organization, its subscription, owner accounts,
 * and default Chart of Accounts for a completed Safepay payment tracker.
 */
export async function activateOrganizationFromSafepay(
  tracker: string
): Promise<{ activated: boolean; alreadyApproved?: boolean; organizationId?: number }> {
  const proof = await prisma.paymentProof.findFirst({
    where: { referenceId: tracker, method: "SAFEPAY" },
  });

  if (!proof) {
    return { activated: false };
  }

  if (proof.status === "approved") {
    return { activated: true, alreadyApproved: true, organizationId: proof.organizationId };
  }

  let billingCycle: "monthly" | "yearly" = "monthly";
  if (proof.notes) {
    try {
      const parsed = JSON.parse(proof.notes);
      if (parsed?.billingCycle === "yearly" || parsed?.billingCycle === "annually") {
        billingCycle = "yearly";
      }
    } catch {
      // Ignore malformed notes and default to monthly
    }
  }

  const now = new Date();
  const durationDays = billingCycle === "yearly" ? 365 : 30;
  const currentPeriodEnd = new Date(now.getTime() + durationDays * 24 * 60 * 60 * 1000);

  await prisma.paymentProof.update({
    where: { id: proof.id },
    data: { status: "approved" },
  });

  await prisma.subscription.upsert({
    where: { organizationId: proof.organizationId },
    update: {
      status: "active",
      planId: proof.planId,
      currentPeriodEnd,
    },
    create: {
      organizationId: proof.organizationId,
      planId: proof.planId,
      status: "active",
      currentPeriodEnd,
    },
  });

  // Never auto-suspend/overwrite the platform workspace status unnecessarily,
  // but activating pending/suspended customer orgs is safe.
  if (proof.organizationId !== 1) {
    await prisma.organization.update({
      where: { id: proof.organizationId },
      data: { status: "active" },
    });
  }

  // Activate any owner user still in signup/pending state
  const owners = await prisma.organizationMember.findMany({
    where: { organizationId: proof.organizationId, role: "OWNER" },
    select: { userId: true },
  });
  const ownerIds = owners.map((m) => m.userId);
  if (ownerIds.length > 0) {
    await prisma.user.updateMany({
      where: {
        id: { in: ownerIds },
        status: { in: ["PENDING_PLAN_SELECTION", "PENDING_APPROVAL", "PENDING_VERIFICATION"] },
      },
      data: { status: "ACTIVE" },
    });
  }

  // Seed default Chart of Accounts if not yet created
  const existingCount = await prisma.chartOfAccount.count({
    where: { organizationId: proof.organizationId },
  });
  if (existingCount === 0) {
    await prisma.chartOfAccount.createMany({
      data: defaultAccounts.map((account) => ({
        ...account,
        organizationId: proof.organizationId,
        isActive: true,
      })),
    });
  }

  return { activated: true, organizationId: proof.organizationId };
}

/**
 * Mark a pending Safepay PaymentProof as rejected when Safepay reports failure.
 */
export async function markSafepayPaymentFailed(tracker: string): Promise<void> {
  await prisma.paymentProof.updateMany({
    where: { referenceId: tracker, method: "SAFEPAY", status: "pending" },
    data: { status: "rejected" },
  });
}
