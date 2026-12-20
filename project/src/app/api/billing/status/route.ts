import { NextResponse } from "next/server";
import { checkSafepayAvailability } from "@/lib/billing/safepay";

export const dynamic = "force-dynamic";

/**
 * GET /api/billing/status
 * Public lightweight check returning whether online card checkout (Safepay)
 * is currently active so signup and billing UIs can show Card as unavailable
 * when merchant onboarding is still pending.
 */
export async function GET() {
  const status = await checkSafepayAvailability();
  return NextResponse.json({
    cardAvailable: status.available,
    reason: status.reason,
  });
}
