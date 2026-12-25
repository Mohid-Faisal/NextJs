import bcrypt from "bcryptjs";
import { Country } from "country-state-city";
import { prisma } from "@/lib/prisma";
import { createHandler, fail, ok } from "@/lib/api/handler";
import { attachSessionCookie, createSession, resolveMembership } from "@/lib/core/auth";
import { DEMO_EMAIL, ensureDemoAccountExists } from "@/lib/auth/demoAccount";
import { getClientIp, rateLimit, rateLimitResponse } from "@/lib/rateLimit";
import { audit } from "@/lib/audit";
import { sendNewDeviceLoginAlertEmail } from "@/lib/email";
import { lookupIpGeo } from "@/lib/geo/ipLookup";

const DUMMY_HASH = "$2a$12$RI8voG1BmFtHGW9VpQTDGOQwLPIyT8Qo0v8Sf9RKWdOnMKWDgbk7O";
const msgFail = (message: string, status: number) => fail(message, status, { message });

async function resolveLoginMeta(req: Request, ip: string) {
  const rawCountry = req.headers.get("x-vercel-ip-country") || req.headers.get("cf-ipcountry");
  let countryCode = rawCountry ? rawCountry.trim().toUpperCase() : null;
  let countryName = countryCode ? (Country.getCountryByCode(countryCode)?.name ?? countryCode) : null;
  const parts = [req.headers.get("x-vercel-ip-city"), req.headers.get("x-vercel-ip-country-region")]
    .map((v) => (v ? decodeURIComponent(v).trim() : "")).concat(countryName || "").filter(Boolean);
  let location: string | null = parts.length > 0 ? parts.join(", ") : null;

  if (!countryCode || !location) {
    const ipGeo = await lookupIpGeo(ip);
    if (ipGeo && !ipGeo.isPrivate) {
      location ||= ipGeo.location;
      countryCode ||= ipGeo.countryCode;
      countryName ||= ipGeo.countryName;
    }
  }
  const macAddress = req.headers.get("x-device-mac")?.trim() || null;
  return { ...(location && { location }), ...(countryCode && { countryCode }), ...(countryName && { countryName }), ...(macAddress && { macAddress }) };
}

export const POST = createHandler({ auth: "none", errorMessage: "Server error." }, async ({ req }) => {
  const ip = getClientIp(req);
  const ipLimit = rateLimit(`login:ip:${ip}`, 10, 5 * 60 * 1000);
  if (!ipLimit.allowed) return rateLimitResponse(ipLimit);

  const { email, password } = await req.json();
  if (!email || !password) return msgFail("Email and password are required.", 400);

  const normalizedEmail = String(email).trim().toLowerCase();
  const emailLimit = rateLimit(`login:email:${normalizedEmail}`, 5, 5 * 60 * 1000);
  if (!emailLimit.allowed) return rateLimitResponse(emailLimit);

  if (normalizedEmail === DEMO_EMAIL.toLowerCase()) await ensureDemoAccountExists();

  const user = await prisma.user.findUnique({ where: { email: normalizedEmail } });
  const passwordMatch = await bcrypt.compare(String(password), user ? user.password : DUMMY_HASH).catch(() => false);
  const loginMeta = await resolveLoginMeta(req, ip);

  if (!user || !passwordMatch) {
    await audit(null, req, "login.failure", "User", null, { email: normalizedEmail, ...loginMeta });
    return msgFail("Invalid email or password.", 401);
  }
  if (!user.isApproved) return msgFail("Your account is pending approval. Please wait for an administrator to approve your account.", 403);

  const status = user.status?.toUpperCase() || "";
  if (status !== "ACTIVE" && !status.startsWith("PENDING_2FA_") && !status.startsWith("PENDING_PASSWORD_RESET_")) {
    return msgFail("Your account is not active. Please contact an administrator.", 403);
  }

  await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
  const membership = await resolveMembership(user.id);
  if (!membership) return msgFail("No organization linked to this account. Contact support.", 403);
  if (membership.orgStatus === "suspended") return msgFail("Your organization has been suspended. Contact support.", 403);

  const currentIp = ip === "unknown" ? null : ip;
  const { token } = await createSession(
    { userId: user.id, email: user.email, name: user.name, organizationId: membership.organizationId, orgRole: membership.orgRole, orgStatus: membership.orgStatus, platformRole: user.platformRole },
    { ip: currentIp, userAgent: req.headers.get("user-agent") }
  );

  try {
    const prior = await prisma.authSession.findMany({ where: { userId: user.id, ipAddress: { not: null } }, select: { ipAddress: true }, take: 100, orderBy: { createdAt: "desc" } });
    const seenIps = new Set(prior.map((s) => s.ipAddress));
    if (currentIp && seenIps.size > 0 && !seenIps.has(currentIp)) {
      await sendNewDeviceLoginAlertEmail(user.email, user.name, currentIp, req.headers.get("user-agent"), new Date());
    }
  } catch (err) { console.error("Login alert check failed:", err); }

  await audit({ userId: user.id, email: user.email, organizationId: membership.organizationId }, req, "login.success", "User", user.id, Object.keys(loginMeta).length > 0 ? loginMeta : undefined);
  return attachSessionCookie(
    ok({ success: true, message: "Login successful!", organization: { id: membership.organizationId, name: membership.orgName, slug: membership.orgSlug, role: membership.orgRole, status: membership.orgStatus } }),
    token
  );
});
