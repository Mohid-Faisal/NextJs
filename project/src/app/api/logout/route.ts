import { cookies } from "next/headers";
import { createHandler, ok } from "@/lib/api/handler";
import { attachSessionCookie, revokeSession, SESSION_COOKIE, verifySessionToken } from "@/lib/core/auth";

export const POST = createHandler({ auth: "none" }, async ({ req }) => {
  try {
    const bearer = req.headers.get("authorization");
    const token =
      (bearer?.startsWith("Bearer ") ? bearer.slice(7) : null) ??
      (await cookies()).get(SESSION_COOKIE)?.value ??
      null;
    const sid = token ? (verifySessionToken(token)?.sid ?? null) : null;
    if (sid) await revokeSession(sid);
  } catch { /* non-fatal */ }
  return attachSessionCookie(ok({ success: true }));
});
