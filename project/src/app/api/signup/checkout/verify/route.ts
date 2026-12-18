import { NextRequest, NextResponse } from "next/server";
import { clearPlanSelectionCookie } from "@/lib/auth/planSelectionToken";
import { activateOrganizationFromCheckout, getStripe } from "@/lib/billing/stripe";

/**
 * GET /api/signup/checkout/verify?session_id=...
 * Verifies a completed Stripe Checkout Session after redirect back to /auth/signup
 * and idempotently activates the workspace immediately.
 */
export async function GET(request: NextRequest) {
  const stripe = getStripe();
  if (!stripe) {
    return NextResponse.json(
      { success: false, message: "Stripe is not configured." },
      { status: 503 }
    );
  }

  const sessionId = request.nextUrl.searchParams.get("session_id")?.trim();
  if (!sessionId) {
    return NextResponse.json(
      { success: false, message: "Missing session_id" },
      { status: 400 }
    );
  }

  try {
    const cs = await stripe.checkout.sessions.retrieve(sessionId);
    if (cs.payment_status !== "paid" && cs.status !== "complete") {
      return NextResponse.json(
        { success: false, message: "Payment has not completed yet." },
        { status: 402 }
      );
    }

    await activateOrganizationFromCheckout(stripe, cs);

    const res = NextResponse.json({
      success: true,
      message: "Payment verified and workspace activated.",
    });
    return clearPlanSelectionCookie(res);
  } catch (error) {
    console.error("Error verifying signup checkout:", error);
    return NextResponse.json(
      { success: false, message: "Failed to verify payment session" },
      { status: 500 }
    );
  }
}
