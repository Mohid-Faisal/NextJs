import { createHandler, ok } from "@/lib/api/handler";
import { reportError } from "@/lib/logger";

export const POST = createHandler({ auth: "none" }, async ({ req }) => {
  try {
    const body = await req.json().catch(() => ({}));
    const message = typeof body?.message === "string" ? body.message.slice(0, 500) : "client error";
    const digest = typeof body?.digest === "string" ? body.digest.slice(0, 64) : undefined;
    await reportError(new Error(message), { source: "client", digest });
  } catch { /* Never fail UI on error reporting */ }
  return ok({ ok: true });
});
