import crypto from "node:crypto";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { defaultAccounts } from "@/lib/accounts/defaultAccounts";
import { computePlanAmountPkr, getLocalPricingContextForCurrency, parsePlanFeatures } from "@/lib/planPricing";
import { PLAN_SELECTION_COOKIE, verifyPlanSelectionToken } from "@/lib/core/auth";
import { assertTransition, PAYMENT_PROOF_STATUS_MACHINE } from "@/lib/stateMachines";

export type SafepayEnvironment = "sandbox" | "production";
export type SafepayConfig = {
  environment: SafepayEnvironment; apiKey: string; v1Secret: string;
  webhookSecret: string; apiBaseUrl: string; checkoutBaseUrl: string;
};

export class SafepayUnavailableError extends Error {
  code = "SAFEPAY_UNAVAILABLE" as const;
  constructor(message = "Card payments are currently unavailable. Please choose JazzCash, Easypaisa, Bank Transfer, or Cash.") {
    super(message);
    this.name = "SafepayUnavailableError";
  }
}

let availabilityCache: { available: boolean; reason: string | null; expiresAt: number } | null = null;
export function invalidateSafepayAvailabilityCache(): void { availabilityCache = null; }

export function getSafepayConfig(): SafepayConfig | null {
  const apiKey = process.env.SAFEPAY_API_KEY?.trim();
  if (!apiKey) return null;
  const environment: SafepayEnvironment =
    (process.env.SAFEPAY_ENVIRONMENT || "sandbox").toLowerCase().trim() === "production" ? "production" : "sandbox";
  const host = environment === "production" ? "api.getsafepay.com" : "sandbox.api.getsafepay.com";
  return {
    environment, apiKey,
    v1Secret: (process.env.SAFEPAY_V1_SECRET || "").trim(),
    webhookSecret: (process.env.SAFEPAY_WEBHOOK_SECRET || "").trim(),
    apiBaseUrl: `https://${host}`,
    checkoutBaseUrl: environment === "production" ? "https://getsafepay.com/embedded/" : "https://sandbox.api.getsafepay.com/embedded/",
  };
}

export const isSafepayConfigured = (): boolean => getSafepayConfig() !== null;

async function safepayPost(config: SafepayConfig, path: string, body: unknown, timeoutMs?: number) {
  const controller = timeoutMs ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    return await fetch(`${config.apiBaseUrl}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-SFPY-MERCHANT-SECRET": config.v1Secret },
      body: JSON.stringify(body),
      ...(controller ? { signal: controller.signal, cache: "no-store" as const } : {}),
    });
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function checkSafepayAvailability(): Promise<{ available: boolean; reason: string | null }> {
  if (process.env.SAFEPAY_CARD_ENABLED?.toLowerCase().trim() === "false") {
    return { available: false, reason: "Card payments are temporarily unavailable. Please choose another payment method." };
  }
  const config = getSafepayConfig();
  if (!config?.v1Secret) {
    return { available: false, reason: "Card payments are not enabled yet. Please choose another payment method." };
  }
  const now = Date.now();
  if (availabilityCache && availabilityCache.expiresAt > now) {
    return { available: availabilityCache.available, reason: availabilityCache.reason };
  }
  let available = false;
  let reason: string | null = "Card payments are temporarily unavailable while verification is in progress.";
  try {
    const res = await safepayPost(config, "/client/passport/v1/token", {}, 4000);
    if (res.ok) { available = true; reason = null; }
  } catch (err) {
    console.warn("[safepay] Availability probe failed:", err instanceof Error ? err.message : err);
  }
  availabilityCache = { available, reason, expiresAt: now + 5 * 60 * 1000 };
  return { available, reason };
}

export function calculatePlanAmountPkr(plan: { priceMonthlyUsd: unknown; features: unknown }, billingCycle: string) {
  const { amountPkr, normalizedCycle } = computePlanAmountPkr(plan, billingCycle);
  return { amountPkr, normalizedCycle };
}

export async function createSafepayCheckoutSession(opts: {
  config: SafepayConfig;
  plan: { id: number; code: string; name: string; priceMonthlyUsd: unknown; features: unknown };
  billingCycle: string; organizationId: number; redirectUrl: string; cancelUrl: string;
}): Promise<{ url: string; tracker: string; orderId: string; amount: number; currency: string }> {
  const { config, plan, organizationId } = opts;
  const { amountPkr, normalizedCycle } = calculatePlanAmountPkr(plan, opts.billingCycle);
  if (!Number.isFinite(amountPkr) || amountPkr <= 0) throw new Error("Invalid plan amount for Safepay checkout");
  if (!config.v1Secret) throw new Error("SAFEPAY_V1_SECRET is missing.");

  const orderId = `PSS-${organizationId}-${plan.code}-${normalizedCycle}-${Date.now()}`;
  const sessionRes = await safepayPost(config, "/order/payments/v3/", {
    merchant_api_key: config.apiKey, intent: "CYBERSOURCE", mode: "payment", currency: "PKR", amount: Math.round(amountPkr * 100),
  });
  const sessionPayload = await sessionRes.json().catch(() => null);
  const tracker: string | undefined = sessionPayload?.data?.tracker?.token || sessionPayload?.data?.token || sessionPayload?.token;

  if (!sessionRes.ok || !tracker) {
    const detail = (Array.isArray(sessionPayload?.status?.errors) ? sessionPayload.status.errors.join(", ") : "") || sessionPayload?.message || `HTTP ${sessionRes.status}`;
    if (sessionRes.status === 401 || detail.toLowerCase().includes("client not permitted")) {
      invalidateSafepayAvailabilityCache();
      throw new SafepayUnavailableError("Card payments are temporarily unavailable. Please choose JazzCash, Easypaisa, Bank Transfer, or Cash.");
    }
    throw new Error(`Safepay session init failed: ${detail}`);
  }

  const passportRes = await safepayPost(config, "/client/passport/v1/token", {});
  const passportPayload = await passportRes.json().catch(() => null);
  const tbt: string | undefined = typeof passportPayload?.data === "string" ? passportPayload.data : passportPayload?.data?.token;
  if (!passportRes.ok || !tbt) {
    const detail = (Array.isArray(passportPayload?.status?.errors) ? passportPayload.status.errors.join(", ") : "") || `HTTP ${passportRes.status}`;
    throw new Error(`Safepay passport token failed: ${detail}`);
  }

  await prisma.paymentProof.create({
    data: {
      organizationId, planId: plan.id, amount: amountPkr, currency: "PKR", method: "SAFEPAY",
      referenceId: tracker, status: "pending", notes: JSON.stringify({ orderId, billingCycle: normalizedCycle }),
    },
  });

  const params = new URLSearchParams({
    env: config.environment, tracker, tbt, source: "hosted", order_id: orderId,
    redirect_url: opts.redirectUrl, cancel_url: opts.cancelUrl, webhooks: "true",
  });
  return { url: `${config.checkoutBaseUrl}?${params.toString()}`, tracker, orderId, amount: amountPkr, currency: "PKR" };
}

function verifyHmac(algo: "sha256" | "sha512", secret: string, payload: string, sig: string): boolean {
  if (!secret || !payload || !sig) return false;
  const a = Buffer.from(sig.trim().toLowerCase(), "utf8");
  const b = Buffer.from(crypto.createHmac(algo, secret).update(payload, "utf8").digest("hex"), "utf8");
  return a.length > 0 && a.length === b.length && crypto.timingSafeEqual(a, b);
}

export const verifySafepayRedirectSignature = (tracker: string, sig: string) =>
  verifyHmac("sha256", getSafepayConfig()?.v1Secret ?? "", tracker, sig);

export const verifySafepayWebhookSignature = (rawBody: string, sigHeader: string) =>
  verifyHmac("sha512", getSafepayConfig()?.webhookSecret ?? "", rawBody, sigHeader);

export async function activateOrganizationFromSafepay(
  tracker: string
): Promise<{ activated: boolean; alreadyApproved?: boolean; organizationId?: number }> {
  const proof = await prisma.paymentProof.findFirst({ where: { referenceId: tracker, method: "SAFEPAY" } });
  if (!proof) return { activated: false };
  if (proof.status === "approved") return { activated: true, alreadyApproved: true, organizationId: proof.organizationId };
  assertTransition(PAYMENT_PROOF_STATUS_MACHINE, proof.status, "approved");

  let isYearly = false;
  if (proof.notes) {
    try { const p = JSON.parse(proof.notes); isYearly = p?.billingCycle === "yearly" || p?.billingCycle === "annually"; } catch { /* monthly */ }
  }
  const currentPeriodEnd = new Date(Date.now() + (isYearly ? 365 : 30) * 24 * 60 * 60 * 1000);
  await prisma.paymentProof.update({ where: { id: proof.id }, data: { status: "approved" } });
  await prisma.subscription.upsert({
    where: { organizationId: proof.organizationId },
    update: { status: "active", planId: proof.planId, currentPeriodEnd },
    create: { organizationId: proof.organizationId, planId: proof.planId, status: "active", currentPeriodEnd },
  });
  if (proof.organizationId !== 1) {
    await prisma.organization.update({ where: { id: proof.organizationId }, data: { status: "active" } });
  }

  const owners = await prisma.organizationMember.findMany({ where: { organizationId: proof.organizationId, role: "OWNER" }, select: { userId: true } });
  if (owners.length > 0) {
    await prisma.user.updateMany({
      where: { id: { in: owners.map((m) => m.userId) }, status: { in: ["PENDING_PLAN_SELECTION", "PENDING_APPROVAL", "PENDING_VERIFICATION"] } },
      data: { status: "ACTIVE" },
    });
  }
  if ((await prisma.chartOfAccount.count({ where: { organizationId: proof.organizationId } })) === 0) {
    await prisma.chartOfAccount.createMany({ data: defaultAccounts.map((a) => ({ ...a, organizationId: proof.organizationId, isActive: true })) });
  }
  return { activated: true, organizationId: proof.organizationId };
}

export async function markSafepayPaymentFailed(tracker: string): Promise<void> {
  await prisma.paymentProof.updateMany({ where: { referenceId: tracker, method: "SAFEPAY", status: "pending" }, data: { status: "rejected" } });
}

export function validatePasswordStrength(password: string): string | null {
  if (typeof password !== "string" || password.length < 8) return "Password must be at least 8 characters long.";
  if (!/[a-zA-Z]/.test(password) || !/[0-9]/.test(password)) return "Password must contain at least one letter and one number.";
  return null;
}

export async function resolvePendingPlanSelectionOwner(
  req: NextRequest,
  body: { userId?: unknown; planSelectionToken?: unknown; organizationId?: unknown }
): Promise<
  | { user: { id: number; name: string; email: string; status: string }; organizationId: number; error?: undefined }
  | { error: { status: number; message: string }; user?: undefined; organizationId?: undefined }
> {
  const token = (typeof body.planSelectionToken === "string" && body.planSelectionToken) || req.cookies.get(PLAN_SELECTION_COOKIE)?.value;
  const expired = { error: { status: 401, message: "Plan selection session expired. Please sign up again." } };
  if (!token) return expired;

  let tokenUserId: number;
  try { tokenUserId = await verifyPlanSelectionToken(token); } catch { return expired; }

  const parsedUserId = body.userId != null ? parseInt(String(body.userId), 10) : tokenUserId;
  if (isNaN(parsedUserId) || parsedUserId !== tokenUserId) {
    return { error: { status: 403, message: "Plan selection not available for this account." } };
  }
  const user = await prisma.user.findUnique({ where: { id: parsedUserId }, select: { id: true, name: true, email: true, status: true } });
  if (!user || user.status !== "PENDING_PLAN_SELECTION") {
    return { error: { status: 403, message: "Plan selection not available for this account." } };
  }
  const ownership = await prisma.organizationMember.findFirst({ where: { userId: user.id, role: "OWNER" }, select: { organizationId: true } });
  if (!ownership) return { error: { status: 403, message: "No organization found for this account." } };
  if (body.organizationId !== undefined && parseInt(String(body.organizationId), 10) !== ownership.organizationId) {
    return { error: { status: 403, message: "Organization mismatch." } };
  }
  return { user, organizationId: ownership.organizationId };
}

export async function createSignupPaymentProof(opts: {
  organizationId: number; plan: { id: number; priceMonthlyUsd: number; features: unknown };
  billingCycle?: unknown; paymentMethod: unknown; referenceId: unknown; receiptUrl?: unknown;
}) {
  const org = await prisma.organization.findUnique({ where: { id: opts.organizationId }, select: { currency: true } });
  const currency = org?.currency || "PKR";
  const { pkrToLocalRate } = await getLocalPricingContextForCurrency(currency);
  const convertedMonthly = opts.plan.priceMonthlyUsd * pkrToLocalRate;
  const features = parsePlanFeatures(opts.plan.features);
  const disc = features.yearlyDiscountPercent !== undefined ? parseFloat(String(features.yearlyDiscountPercent)) : 20;
  const amount = opts.billingCycle === "annually" ? convertedMonthly * 12 * (1 - disc / 100) : convertedMonthly;

  await prisma.paymentProof.create({
    data: {
      organizationId: opts.organizationId, planId: opts.plan.id, amount, currency,
      method: String(opts.paymentMethod).toUpperCase(), referenceId: String(opts.referenceId).trim(),
      receiptUrl: typeof opts.receiptUrl === "string" && opts.receiptUrl ? opts.receiptUrl : null, status: "pending",
    },
  });
}
