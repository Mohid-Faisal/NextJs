import { createHandler, fail, ok } from "@/lib/api/handler";
import {
  activateOrganizationFromSafepay,
  getSafepayConfig,
  markSafepayPaymentFailed,
  verifySafepayWebhookSignature,
} from "@/lib/billing/safepay";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = createHandler(
  { auth: "none", errorMessage: "Handler error" },
  async ({ req }) => {
    const config = getSafepayConfig();
    if (!config?.webhookSecret) return fail("Billing webhook not configured", 503);

    const signature = req.headers.get("x-sfpy-signature");
    if (!signature) return fail("Missing signature", 400);

    // Must verify HMAC against the raw, unparsed request body.
    const rawBody = await req.text();
    if (!verifySafepayWebhookSignature(rawBody, signature)) {
      console.error("Safepay webhook signature verification failed");
      return fail("Invalid signature", 400);
    }

    let event: Record<string, unknown>;
    try {
      event = JSON.parse(rawBody);
    } catch {
      return fail("Invalid JSON payload", 400);
    }

    const eventType = String(event?.type || event?.eventType || "").toLowerCase();
    const data = (event?.data ?? {}) as Record<string, unknown>;
    const notification = (data.notification ?? data) as Record<string, unknown>;
    const tracker = String(
      notification.tracker || data.tracker || notification.token || data.token || ""
    );
    if (!tracker) return ok({ received: true, ignored: "no_tracker" });

    if (eventType === "payment.succeeded" || eventType === "payment.completed" || notification.state === "PAID") {
      await activateOrganizationFromSafepay(tracker);
    } else if (eventType === "payment.failed" || notification.state === "FAILED" || notification.state === "CANCELLED") {
      await markSafepayPaymentFailed(tracker);
    }
    return ok({ received: true });
  }
);
