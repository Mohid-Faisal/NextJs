import { cookies } from "next/headers";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { createHandler, ok } from "@/lib/api/handler";
import { attachSessionCookie, SESSION_COOKIE, verifySessionToken } from "@/lib/core/auth";

async function currentSid(req: NextRequest): Promise<string | null> {
  try {
    const bearer = req.headers.get("authorization");
    const token =
      (bearer?.startsWith("Bearer ") ? bearer.slice(7) : null) ??
      (await cookies()).get(SESSION_COOKIE)?.value ??
      null;
    return token ? (verifySessionToken(token)?.sid ?? null) : null;
  } catch {
    return null;
  }
}

export const GET = createHandler({ auth: "session" }, async ({ req, session }) => {
  const sid = await currentSid(req);
  const rows = await prisma.authSession.findMany({
    where: { userId: session.userId, revokedAt: null, expiresAt: { gt: new Date() } },
    orderBy: { lastSeenAt: "desc" },
    select: { id: true, ipAddress: true, userAgent: true, createdAt: true, lastSeenAt: true, expiresAt: true },
  });
  return ok({ success: true, currentSessionId: sid, sessions: rows.map((r) => ({ ...r, isCurrent: r.id === sid })) });
});

export const DELETE = createHandler({ auth: "session" }, async ({ req, session, searchParams }) => {
  const scope = searchParams.get("scope") || "others";
  const sid = await currentSid(req);
  const now = new Date();

  if (scope === "all") {
    const result = await prisma.authSession.updateMany({
      where: { userId: session.userId, revokedAt: null },
      data: { revokedAt: now },
    });
    return attachSessionCookie(ok({ success: true, revoked: result.count }));
  }

  const result = await prisma.authSession.updateMany({
    where: { userId: session.userId, revokedAt: null, expiresAt: { gt: now }, ...(sid ? { id: { not: sid } } : {}) },
    data: { revokedAt: now },
  });
  return ok({ success: true, revoked: result.count });
});
