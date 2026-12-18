import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  PLAN_SELECTION_COOKIE,
  verifyPlanSelectionToken,
} from "@/lib/auth/planSelectionToken";
import { createPlanCheckoutSession, getStripe } from "@/lib/billing/stripe";

/**
 * POST /api/signup/checkout
 * Authenticated via planSelectionToken for users in PENDING_PLAN_SELECTION state.
 * Creates a Stripe Checkout Session for international card payment during signup.
 */
export async function POST(request: NextRequest) {
  const stripe = getStripe();
  if (!stripe) {
    return NextResponse.json(
      {
        success: false,
        code: "STRIPE_NOT_CONFIGURED",
        message: "Online card payment is not enabled yet. Please select Bank Transfer, Easypaisa, or JazzCash.",
      },
      { status: 503 }
    );
  }

  try {
    const body = await request.json().catch(() => ({}));
    const { userId, planCode, billingCycle, planSelectionToken } = body;

    if (!planCode) {
      return NextResponse.json(
        { success: false, message: "Missing required field: planCode" },
        { status: 400 }
      );
    }

    const cookieToken = request.cookies.get(PLAN_SELECTION_COOKIE)?.value;
    const token =
      (typeof planSelectionToken === "string" && planSelectionToken) || cookieToken;
    if (!token) {
      return NextResponse.json(
        { success: false, message: "Plan selection session expired. Please sign up again." },
        { status: 401 }
      );
    }

    let tokenUserId: number;
    try {
      tokenUserId = await verifyPlanSelectionToken(token);
    } catch {
      return NextResponse.json(
        { success: false, message: "Plan selection session expired. Please sign up again." },
        { status: 401 }
      );
    }

    const parsedUserId = userId != null ? parseInt(String(userId), 10) : tokenUserId;
    if (isNaN(parsedUserId) || parsedUserId !== tokenUserId) {
      return NextResponse.json(
        { success: false, message: "Plan selection not available for this account." },
        { status: 403 }
      );
    }

    const user = await prisma.user.findUnique({
      where: { id: parsedUserId },
      select: { id: true, name: true, email: true, status: true },
    });
    if (!user || user.status !== "PENDING_PLAN_SELECTION") {
      return NextResponse.json(
        { success: false, message: "Plan selection not available for this account." },
        { status: 403 }
      );
    }

    const ownership = await prisma.organizationMember.findFirst({
      where: { userId: user.id, role: "OWNER" },
      select: {
        organizationId: true,
        organization: {
          select: {
            name: true,
            subscription: { select: { stripeCustomerId: true } },
          },
        },
      },
    });
    if (!ownership) {
      return NextResponse.json(
        { success: false, message: "No organization found for this account." },
        { status: 403 }
      );
    }

    const plan = await prisma.plan.findUnique({
      where: { code: String(planCode).trim() },
    });
    if (!plan) {
      return NextResponse.json(
        { success: false, message: `Plan "${planCode}" not found.` },
        { status: 404 }
      );
    }

    const origin = request.nextUrl.origin;
    const checkout = await createPlanCheckoutSession({
      stripe,
      headers: request.headers,
      origin,
      plan,
      billingCycle: String(billingCycle || "monthly"),
      organizationId: ownership.organizationId,
      customerEmail: user.email,
      customerName: ownership.organization?.name || user.name,
      existingCustomerId: ownership.organization?.subscription?.stripeCustomerId ?? null,
      successUrl: `${origin}/auth/signup?checkout=success&session_id={CHECKOUT_SESSION_ID}`,
      cancelUrl: `${origin}/auth/signup?checkout=cancelled`,
    });

    return NextResponse.json({ success: true, url: checkout.url });
  } catch (error) {
    console.error("Error creating signup checkout session:", error);
    return NextResponse.json(
      { success: false, message: "Failed to initialize card payment" },
      { status: 500 }
    );
  }
}
