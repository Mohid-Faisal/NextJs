import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireApiSession } from "@/lib/auth/requireApiSession";
import {
  SafepayUnavailableError,
  createSafepayCheckoutSession,
  getSafepayConfig,
} from "@/lib/billing/safepay";

const MANAGE_ROLES = ["OWNER", "ADMIN"];

/**
 * POST /api/billing/checkout
 * OWNER/ADMIN only. Creates a Safepay hosted checkout session to upgrade or
 * renew the current org's plan, and returns the redirect URL.
 */
export async function POST(req: NextRequest) {
  const auth = await requireApiSession(req);
  if (auth.error) return auth.error;
  const session = auth.session;

  if (!MANAGE_ROLES.includes(session.orgRole)) {
    return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 });
  }

  const config = getSafepayConfig();
  if (!config) {
    return NextResponse.json(
      {
        success: false,
        code: "SAFEPAY_NOT_CONFIGURED",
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
    const origin = req.nextUrl.origin;

    const checkout = await createSafepayCheckoutSession({
      config,
      plan,
      billingCycle,
      organizationId: session.organizationId,
      redirectUrl: `${origin}/dashboard/settings/billing?checkout=success`,
      cancelUrl: `${origin}/dashboard/settings/billing?checkout=cancelled`,
    });

    return NextResponse.json({
      success: true,
      url: checkout.url,
      tracker: checkout.tracker,
    });
  } catch (error) {
    if (error instanceof SafepayUnavailableError) {
      return NextResponse.json(
        {
          success: false,
          code: "SAFEPAY_UNAVAILABLE",
          error: error.message,
        },
        { status: 503 }
      );
    }
    const message = error instanceof Error ? error.message : "Failed to start checkout";
    console.error("Error creating Safepay checkout session:", error);
    return NextResponse.json(
      { success: false, error: message },
      { status: 500 }
    );
  }
}
