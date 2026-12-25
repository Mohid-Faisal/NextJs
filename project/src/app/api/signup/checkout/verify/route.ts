import { createHandler, fail, ok } from "@/lib/api/handler";
import { clearPlanSelectionCookie } from "@/lib/core/auth";
import {
  activateOrganizationFromSafepay,
  getSafepayConfig,
  verifySafepayRedirectSignature,
} from "@/lib/billing/safepay";

const msgFail = (message: string, status: number) => fail(message, status, { message });

export const GET = createHandler(
  { auth: "none", errorMessage: "Failed to verify payment session" },
  async ({ searchParams }) => {
    const config = getSafepayConfig();
    if (!config?.v1Secret) return msgFail("Safepay is not configured.", 503);

    const tracker = (searchParams.get("tracker") || searchParams.get("beacon") || "").trim();
    const sig = (searchParams.get("sig") || searchParams.get("signature") || "").trim();
    if (!tracker || !sig) return msgFail("Missing tracker or signature", 400);
    if (!verifySafepayRedirectSignature(tracker, sig)) return msgFail("Invalid payment signature", 400);

    const result = await activateOrganizationFromSafepay(tracker);
    if (!result.activated) return msgFail("Payment record not found.", 404);

    return clearPlanSelectionCookie(ok({ success: true, message: "Payment verified and workspace activated." }));
  }
);
