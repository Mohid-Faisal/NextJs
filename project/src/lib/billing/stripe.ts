import Stripe from "stripe";
import { prisma } from "@/lib/prisma";
import { defaultAccounts } from "@/lib/accounts/defaultAccounts";
import {
  getLocalPricingContext,
  resolveVisitorCountry,
  toStripeUnitAmount,
} from "@/lib/planPricing";

let cached: Stripe | null = null;

/** Lazily build the Stripe client; returns null if not configured. */
export function getStripe(): Stripe | null {
  if (cached) return cached;
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) return null;
  cached = new Stripe(key, { apiVersion: "2026-06-24.dahlia" });
  return cached;
}

/**
 * Resolve the Stripe Price id for a plan. Prefers the price stored in the
 * plan's `features.stripePriceId`, then falls back to an env var per code
 * (e.g. STRIPE_PRICE_STARTER).
 */
export function resolvePriceId(planCode: string, features?: any, billingCycle?: string): string | null {
  if (billingCycle === "yearly") {
    if (features?.stripePriceIdYearly) return features.stripePriceIdYearly;
    const envKeyYearly = `STRIPE_PRICE_${planCode.toUpperCase()}_YEARLY`;
    if (process.env[envKeyYearly]) return process.env[envKeyYearly];
  }
  if (features?.stripePriceId) return features.stripePriceId;
  const envKey = `STRIPE_PRICE_${planCode.toUpperCase()}`;
  return process.env[envKey] ?? null;
}

/** Map a Stripe subscription status to our internal subscription + org status. */
export function mapStripeStatus(stripeStatus: string): {
  subscriptionStatus: string;
  orgStatus: "active" | "suspended" | "trial";
} {
  switch (stripeStatus) {
    case "active":
      return { subscriptionStatus: "active", orgStatus: "active" };
    case "trialing":
      return { subscriptionStatus: "trialing", orgStatus: "trial" };
    case "past_due":
    case "unpaid":
      return { subscriptionStatus: "past_due", orgStatus: "suspended" };
    case "canceled":
    case "incomplete_expired":
      return { subscriptionStatus: "canceled", orgStatus: "suspended" };
    default:
      // incomplete / paused / unknown — keep usable but mark non-active.
      return { subscriptionStatus: stripeStatus, orgStatus: "active" };
  }
}

/**
 * Apply a billing status transition to an org: updates the subscription row
 * and the org status (suspend-on-unpaid). Never suspends the platform org.
 */
export async function applySubscriptionStatus(
  organizationId: number,
  opts: {
    subscriptionStatus: string;
    orgStatus: "active" | "suspended" | "trial";
    stripeSubscriptionId?: string | null;
    stripeCustomerId?: string | null;
    currentPeriodEnd?: Date | null;
    planId?: number;
  }
): Promise<void> {
  await prisma.subscription.update({
    where: { organizationId },
    data: {
      status: opts.subscriptionStatus,
      ...(opts.planId !== undefined ? { planId: opts.planId } : {}),
      ...(opts.stripeSubscriptionId !== undefined
        ? { stripeSubscriptionId: opts.stripeSubscriptionId }
        : {}),
      ...(opts.stripeCustomerId !== undefined
        ? { stripeCustomerId: opts.stripeCustomerId }
        : {}),
      ...(opts.currentPeriodEnd !== undefined
        ? { currentPeriodEnd: opts.currentPeriodEnd }
        : {}),
    },
  });

  // Don't ever auto-suspend the platform's own workspace.
  if (organizationId !== 1) {
    await prisma.organization.update({
      where: { id: organizationId },
      data: { status: opts.orgStatus },
    });
  }
}

/**
 * Create a Stripe Checkout Session for a plan subscription.
 * Uses a configured Stripe Price ID if available, otherwise dynamically
 * builds `price_data` in the visitor's local currency converted from PKR.
 */
export async function createPlanCheckoutSession(opts: {
  stripe: Stripe;
  headers: { get(name: string): string | null };
  origin: string;
  plan: {
    id: number;
    code: string;
    name: string;
    priceMonthlyUsd: unknown;
    features: unknown;
  };
  billingCycle: string;
  organizationId: number;
  customerEmail: string;
  customerName: string;
  existingCustomerId?: string | null;
  successUrl: string;
  cancelUrl: string;
}): Promise<Stripe.Checkout.Session> {
  const { stripe, plan, billingCycle, organizationId } = opts;
  const isYearly = billingCycle === "yearly" || billingCycle === "annually";
  const normalizedCycle = isYearly ? "yearly" : "monthly";

  let customerId = opts.existingCustomerId ?? null;
  if (!customerId) {
    const customer = await stripe.customers.create({
      email: opts.customerEmail,
      name: opts.customerName,
      metadata: { organizationId: String(organizationId) },
    });
    customerId = customer.id;
    await prisma.subscription.upsert({
      where: { organizationId },
      update: { stripeCustomerId: customerId },
      create: {
        organizationId,
        planId: plan.id,
        status: "pending",
        stripeCustomerId: customerId,
      },
    });
  }

  const priceId = resolvePriceId(plan.code, plan.features, normalizedCycle);
  let lineItems: Stripe.Checkout.SessionCreateParams.LineItem[];
  let currency = "USD";
  let amount = 0;

  if (priceId) {
    lineItems = [{ price: priceId, quantity: 1 }];
  } else {
    const country = resolveVisitorCountry(opts.headers);
    const pricing = await getLocalPricingContext(country);
    // If visitor has no geo header (defaults to PK/PKR), charge international card in USD
    // or use their detected local currency when outside PK.
    const effectivePricing =
      pricing.currency === "PKR"
        ? await getLocalPricingContext("US")
        : pricing;

    currency = effectivePricing.currency;
    let featuresObj: Record<string, any> = {};
    if (typeof plan.features === "string") {
      try {
        featuresObj = JSON.parse(plan.features);
      } catch {
        featuresObj = {};
      }
    } else if (plan.features && typeof plan.features === "object") {
      featuresObj = plan.features as Record<string, any>;
    }
    const discountPercent =
      featuresObj.yearlyDiscountPercent !== undefined &&
      Number.isFinite(Number(featuresObj.yearlyDiscountPercent))
        ? Number(featuresObj.yearlyDiscountPercent)
        : 20;

    const monthlyLocal = Number(plan.priceMonthlyUsd) * effectivePricing.pkrToLocalRate;
    const annualLocal =
      featuresObj.annualPrice !== undefined &&
      Number.isFinite(Number(featuresObj.annualPrice))
        ? Number(featuresObj.annualPrice) * effectivePricing.pkrToLocalRate
        : monthlyLocal * 12 * (1 - discountPercent / 100);

    amount = isYearly ? annualLocal : monthlyLocal;
    const unitAmount = toStripeUnitAmount(amount, currency);

    lineItems = [
      {
        price_data: {
          currency: currency.toLowerCase(),
          product_data: {
            name: `${plan.name} Plan (${isYearly ? "Annual" : "Monthly"})`,
            description: `Proxima Smart Solutions — ${plan.name} subscription`,
          },
          unit_amount: unitAmount,
          recurring: {
            interval: isYearly ? "year" : "month",
          },
        },
        quantity: 1,
      },
    ];
  }

  return stripe.checkout.sessions.create({
    mode: "subscription",
    customer: customerId,
    line_items: lineItems,
    success_url: opts.successUrl,
    cancel_url: opts.cancelUrl,
    client_reference_id: String(organizationId),
    subscription_data: {
      metadata: {
        organizationId: String(organizationId),
        planCode: plan.code,
        billingCycle: normalizedCycle,
      },
    },
    metadata: {
      organizationId: String(organizationId),
      planCode: plan.code,
      billingCycle: normalizedCycle,
      currency,
      amount: String(Math.round(amount * 100) / 100),
    },
  });
}

/**
 * Idempotently activate an organization, its subscription, owner account,
 * default chart of accounts, and approved payment record from a completed
 * Stripe Checkout Session.
 */
export async function activateOrganizationFromCheckout(
  stripe: Stripe,
  cs: Stripe.Checkout.Session
): Promise<void> {
  const orgIdRaw = cs.metadata?.organizationId || cs.client_reference_id;
  const orgId = orgIdRaw ? parseInt(orgIdRaw, 10) : NaN;
  if (!Number.isFinite(orgId)) return;

  const planCode = cs.metadata?.planCode;
  const plan = planCode
    ? await prisma.plan.findUnique({ where: { code: planCode } })
    : null;

  let currentPeriodEnd: Date | null = null;
  let stripeSubscriptionId: string | null = null;
  if (cs.subscription) {
    stripeSubscriptionId =
      typeof cs.subscription === "string" ? cs.subscription : cs.subscription.id;
    try {
      const sub = await stripe.subscriptions.retrieve(stripeSubscriptionId);
      const itemEnd = (
        sub.items?.data?.[0] as unknown as { current_period_end?: number } | undefined
      )?.current_period_end;
      const topEnd = (sub as unknown as { current_period_end?: number })
        .current_period_end;
      const ts = topEnd ?? itemEnd;
      if (ts) currentPeriodEnd = new Date(ts * 1000);
    } catch {
      // Non-fatal
    }
  }

  const stripeCustomerId =
    typeof cs.customer === "string" ? cs.customer : cs.customer?.id ?? null;

  await applySubscriptionStatus(orgId, {
    subscriptionStatus: "active",
    orgStatus: "active",
    stripeSubscriptionId,
    stripeCustomerId,
    currentPeriodEnd,
    planId: plan?.id,
  });

  // Activate any owner user still in signup/pending state
  const owners = await prisma.organizationMember.findMany({
    where: { organizationId: orgId, role: "OWNER" },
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
    where: { organizationId: orgId },
  });
  if (existingCount === 0) {
    await prisma.chartOfAccount.createMany({
      data: defaultAccounts.map((account) => ({
        ...account,
        organizationId: orgId,
        isActive: true,
      })),
    });
  }

  // Record approved PaymentProof idempotently for SaaS Invoices / audit trail
  if (plan) {
    const existingProof = await prisma.paymentProof.findFirst({
      where: { organizationId: orgId, referenceId: cs.id },
      select: { id: true },
    });
    if (!existingProof) {
      const paidAmount =
        typeof cs.amount_total === "number" && cs.amount_total > 0
          ? cs.amount_total / 100
          : Number(cs.metadata?.amount || plan.priceMonthlyUsd);
      const paidCurrency = (
        cs.currency ||
        cs.metadata?.currency ||
        "USD"
      ).toUpperCase();

      await prisma.paymentProof.create({
        data: {
          organizationId: orgId,
          planId: plan.id,
          amount: paidAmount,
          currency: paidCurrency,
          method: "STRIPE",
          referenceId: cs.id,
          status: "approved",
        },
      });
    }
  }
}
