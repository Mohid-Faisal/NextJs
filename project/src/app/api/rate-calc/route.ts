import { createHandler, ok } from "@/lib/api/handler";
import { calculateMultiVendorRates } from "@/lib/rates/parser";

export const POST = createHandler(async ({ req, session }) => {
  const { status, payload } = await calculateMultiVendorRates(session, (await req.json()) as Record<string, unknown>);
  return ok(payload, status);
});
