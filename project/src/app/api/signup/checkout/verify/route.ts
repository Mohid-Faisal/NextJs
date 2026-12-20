import { NextRequest, NextResponse } from "next/server";
import { clearPlanSelectionCookie } from "@/lib/auth/planSelectionToken";
import {
  activateOrganizationFromSafepay,
  getSafepayConfig,
  verifySafepayRedirectSignature,
} from "@/lib/billing/safepay";

/**
 * GET /api/signup/checkout/verify?tracker=...&sig=...
 * Verifies Safepay's HMAC-SHA256 redirect signature after payment completion
 * and idempotently activates the workspace immediately.
 */
export async function GET(request: NextRequest) {
  const config = getSafepayConfig();
  if (!config || !config.v1Secret) {
    return NextResponse.json(
      { success: false, message: "Safepay is not configured." },
      { status: 503 }
    );
  }

  const sp = request.nextUrl.searchParams;
  const tracker = (sp.get("tracker") || sp.get("beacon") || "").trim();
  const sig = (sp.get("sig") || sp.get("signature") || "").trim();

  if (!tracker || !sig) {
    return NextResponse.json(
      { success: false, message: "Missing tracker or signature" },
      { status: 400 }
    );
  }

  if (!verifySafepayRedirectSignature(tracker, sig)) {
    return NextResponse.json(
      { success: false, message: "Invalid payment signature" },
      { status: 400 }
    );
  }

  try {
    const result = await activateOrganizationFromSafepay(tracker);
    if (!result.activated) {
      return NextResponse.json(
        { success: false, message: "Payment record not found." },
        { status: 404 }
      );
    }

    const res = NextResponse.json({
      success: true,
      message: "Payment verified and workspace activated.",
    });
    return clearPlanSelectionCookie(res);
  } catch (error) {
    console.error("Error verifying Safepay checkout:", error);
    return NextResponse.json(
      { success: false, message: "Failed to verify payment session" },
      { status: 500 }
    );
  }
}
