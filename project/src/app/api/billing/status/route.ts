import { createHandler, ok } from "@/lib/api/handler";
import { checkSafepayAvailability } from "@/lib/billing/safepay";

export const dynamic = "force-dynamic";

export const GET = createHandler({ auth: "none" }, async () => {
  const status = await checkSafepayAvailability();
  return ok({ cardAvailable: status.available, reason: status.reason });
});
