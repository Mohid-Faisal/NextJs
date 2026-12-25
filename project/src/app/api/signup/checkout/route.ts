import { prisma } from "@/lib/prisma";
import { createHandler, fail, ok } from "@/lib/api/handler";
import {
  SafepayUnavailableError,
  createSafepayCheckoutSession,
  getSafepayConfig,
  resolvePendingPlanSelectionOwner,
} from "@/lib/billing/safepay";

const msgFail = (message: string, status: number, extra?: Record<string, unknown>) =>
  fail(message, status, { message, ...(extra ?? {}) });

export const POST = createHandler({ auth: "none" }, async ({ req }) => {
  const config = getSafepayConfig();
  if (!config) {
    return msgFail(
      "Online card payment is not enabled yet. Please select Bank Transfer, Easypaisa, or JazzCash.",
      503,
      { code: "SAFEPAY_NOT_CONFIGURED" }
    );
  }

  const body = await req.json().catch(() => ({}));
  const { planCode, billingCycle } = body;
  if (!planCode) return msgFail("Missing required field: planCode", 400);

  const auth = await resolvePendingPlanSelectionOwner(req, body);
  if (auth.error) return msgFail(auth.error.message, auth.error.status);

  const plan = await prisma.plan.findUnique({ where: { code: String(planCode).trim() } });
  if (!plan) return msgFail(`Plan "${planCode}" not found.`, 404);

  try {
    const origin = req.nextUrl.origin;
    const checkout = await createSafepayCheckoutSession({
      config,
      plan,
      billingCycle: String(billingCycle || "monthly"),
      organizationId: auth.organizationId,
      redirectUrl: `${origin}/auth/signup?checkout=success`,
      cancelUrl: `${origin}/auth/signup?checkout=cancelled`,
    });
    return ok({ success: true, url: checkout.url, tracker: checkout.tracker });
  } catch (error) {
    if (error instanceof SafepayUnavailableError) {
      return msgFail(error.message, 503, { code: "SAFEPAY_UNAVAILABLE" });
    }
    const message = error instanceof Error ? error.message : "Failed to initialize card payment";
    console.error("Error creating signup Safepay checkout session:", error);
    return msgFail(message, 500);
  }
});
