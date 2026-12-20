import { NextRequest, NextResponse } from "next/server";
import {
  activateOrganizationFromSafepay,
  getSafepayConfig,
  markSafepayPaymentFailed,
  verifySafepayWebhookSignature,
} from "@/lib/billing/safepay";

// Safepay webhook verification requires the raw, unparsed request body.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const config = getSafepayConfig();
  if (!config || !config.webhookSecret) {
    return NextResponse.json(
      { success: false, error: "Billing webhook not configured" },
      { status: 503 }
    );
  }

  const signature = req.headers.get("x-sfpy-signature");
  if (!signature) {
    return NextResponse.json({ success: false, error: "Missing signature" }, { status: 400 });
  }

  const rawBody = await req.text();
  if (!verifySafepayWebhookSignature(rawBody, signature)) {
    console.error("Safepay webhook signature verification failed");
    return NextResponse.json({ success: false, error: "Invalid signature" }, { status: 400 });
  }

  let event: Record<string, any>;
  try {
    event = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ success: false, error: "Invalid JSON payload" }, { status: 400 });
  }

  const eventType = String(event?.type || event?.eventType || "").toLowerCase();
  const data = event?.data || {};
  const notification = data?.notification || data;
  const tracker: string | undefined =
    notification?.tracker || data?.tracker || notification?.token || data?.token;

  if (!tracker) {
    return NextResponse.json({ received: true, ignored: "no_tracker" });
  }

  try {
    if (
      eventType === "payment.succeeded" ||
      eventType === "payment.completed" ||
      notification?.state === "PAID"
    ) {
      await activateOrganizationFromSafepay(tracker);
    } else if (
      eventType === "payment.failed" ||
      notification?.state === "FAILED" ||
      notification?.state === "CANCELLED"
    ) {
      await markSafepayPaymentFailed(tracker);
    }
  } catch (err) {
    console.error(`Error handling Safepay webhook ${eventType}:`, err);
    return NextResponse.json({ success: false, error: "Handler error" }, { status: 500 });
  }

  return NextResponse.json({ received: true });
}
