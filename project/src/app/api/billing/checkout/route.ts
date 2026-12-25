import { prisma } from "@/lib/prisma";
import { createHandler, fail, ok } from "@/lib/api/handler";
import {
  SafepayUnavailableError,
  createSafepayCheckoutSession,
  getSafepayConfig,
} from "@/lib/billing/safepay";

export const POST = createHandler({ roles: ["OWNER", "ADMIN"] }, async ({ req, orgId }) => {
  const config = getSafepayConfig();
  if (!config) {
    return fail(
      "Online card payment is not enabled yet. Please use another payment method or contact support.",
      503,
      { code: "SAFEPAY_NOT_CONFIGURED" }
    );
  }

  const body = await req.json().catch(() => ({}));
  const planCode = String(body?.planCode || "").trim();
  if (!planCode) return fail("planCode is required", 400);

  const plan = await prisma.plan.findUnique({ where: { code: planCode } });
  if (!plan) return fail("Unknown plan", 404);

  try {
    const origin = req.nextUrl.origin;
    const checkout = await createSafepayCheckoutSession({
      config,
      plan,
      billingCycle: String(body?.billingCycle || "monthly").trim(),
      organizationId: orgId,
      redirectUrl: `${origin}/dashboard/settings/billing?checkout=success`,
      cancelUrl: `${origin}/dashboard/settings/billing?checkout=cancelled`,
    });
    return ok({ success: true, url: checkout.url, tracker: checkout.tracker });
  } catch (error) {
    if (error instanceof SafepayUnavailableError) {
      return fail(error.message, 503, { code: "SAFEPAY_UNAVAILABLE" });
    }
    const message = error instanceof Error ? error.message : "Failed to start checkout";
    console.error("Error creating Safepay checkout session:", error);
    return fail(message, 500);
  }
});
