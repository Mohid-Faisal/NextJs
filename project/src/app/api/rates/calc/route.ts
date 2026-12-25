import { createHandler, ok } from "@/lib/api/handler";
import { calculateSingleVendorRate } from "@/lib/rates/parser";

export const POST = createHandler(async ({ req, session }) => {
  const { status, payload } = await calculateSingleVendorRate(session, (await req.json()) as Record<string, unknown>);
  return ok(payload, status);
});
