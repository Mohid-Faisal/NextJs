import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireApiSession } from "@/lib/auth/requireApiSession";
import { createPlanCheckoutSession, getStripe } from "@/lib/billing/stripe";

const MANAGE_ROLES = ["OWNER", "ADMIN"];

/**
 * POST /api/billing/checkout
 * OWNER/ADMIN only. Creates a Stripe Checkout session to subscribe the current
 * org to the requested plan, and returns the redirect URL.
 */
export async function POST(req: NextRequest) {
  const auth = await requireApiSession(req);
  if (auth.error) return auth.error;
  const session = auth.session;

  if (!MANAGE_ROLES.includes(session.orgRole)) {
    return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 });
  }

  const stripe = getStripe();
  if (!stripe) {
    return NextResponse.json(
      {
        success: false,
        code: "STRIPE_NOT_CONFIGURED",
        error: "Online card payment is not enabled yet. Please use another payment method or contact support.",
      },
      { status: 503 }
    );
  }

  try {
    const body = await req.json().catch(() => ({}));
    const planCode = String(body?.planCode || "").trim();
    if (!planCode) {
      return NextResponse.json({ success: false, error: "planCode is required" }, { status: 400 });
    }

    const plan = await prisma.plan.findUnique({ where: { code: planCode } });
    if (!plan) {
      return NextResponse.json({ success: false, error: "Unknown plan" }, { status: 404 });
    }

    const billingCycle = String(body?.billingCycle || "monthly").trim();

    const org = await prisma.organization.findUnique({
      where: { id: session.organizationId },
      select: {
        name: true,
        subscription: { select: { stripeCustomerId: true } },
      },
    });

    const origin = req.nextUrl.origin;
    const checkout = await createPlanCheckoutSession({
      stripe,
      headers: req.headers,
      origin,
      plan,
      billingCycle,
      organizationId: session.organizationId,
      customerEmail: session.email,
      customerName: org?.name ?? session.email,
      existingCustomerId: org?.subscription?.stripeCustomerId ?? null,
      successUrl: `${origin}/dashboard/settings/billing?checkout=success&session_id={CHECKOUT_SESSION_ID}`,
      cancelUrl: `${origin}/dashboard/settings/billing?checkout=cancelled`,
    });

    return NextResponse.json({ success: true, url: checkout.url });
  } catch (error) {
    console.error("Error creating checkout session:", error);
    return NextResponse.json(
      { success: false, error: "Failed to start checkout" },
      { status: 500 }
    );
  }
}
