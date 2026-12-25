import { prisma } from "@/lib/prisma";
import { createHandler, fail, ok } from "@/lib/api/handler";
import { attachSessionCookie, createSession, resolveMembership } from "@/lib/core/auth";
import { DEMO_EMAIL, ensureDemoAccountExists } from "@/lib/auth/demoAccount";
import { getClientIp, rateLimit, rateLimitResponse } from "@/lib/rateLimit";
import { audit } from "@/lib/audit";

const unavailable = () =>
  fail("Demo workspace is currently unavailable.", 503, { message: "Demo workspace is currently unavailable." });

export const POST = createHandler(
  { auth: "none", errorMessage: "Unable to launch demo. Please try again." },
  async ({ req }) => {
    const ip = getClientIp(req);
    const ipLimit = rateLimit(`demo-login:ip:${ip}`, 15, 5 * 60 * 1000);
    if (!ipLimit.allowed) return rateLimitResponse(ipLimit);

    await ensureDemoAccountExists();
    const user = await prisma.user.findUnique({ where: { email: DEMO_EMAIL.toLowerCase() } });
    if (!user || !user.isApproved || user.status?.toUpperCase() !== "ACTIVE") return unavailable();

    await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
    const membership = await resolveMembership(user.id);
    if (!membership || membership.orgStatus === "suspended") return unavailable();

    const { token } = await createSession(
      {
        userId: user.id, email: user.email, name: user.name,
        organizationId: membership.organizationId, orgRole: membership.orgRole,
        orgStatus: membership.orgStatus, platformRole: user.platformRole,
      },
      { ip: ip === "unknown" ? null : ip, userAgent: req.headers.get("user-agent") }
    );

    await audit(
      { userId: user.id, email: user.email, organizationId: membership.organizationId },
      req, "login.success", "User", user.id, { demo: true }
    );

    return attachSessionCookie(
      ok({
        success: true,
        message: "Welcome to the live demo workspace!",
        organization: {
          id: membership.organizationId, name: membership.orgName,
          slug: membership.orgSlug, role: membership.orgRole, status: membership.orgStatus,
        },
      }),
      token
    );
  }
);
