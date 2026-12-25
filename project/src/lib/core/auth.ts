import { randomUUID } from "crypto";
import jwt from "jsonwebtoken";
import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { defaultAccounts } from "@/lib/accounts/defaultAccounts";
import { getOrgPlan } from "@/lib/billing/usage";
import { resolvePlanTrialDays } from "@/lib/saas/trialStatus";
import { resolveRoleName, type RoleName } from "@/lib/auth/roles";

export { resolveRoleName, type RoleName };

// ─── JWT Secret ──────────────────────────────────────────────────────────────

/** Fail closed when JWT_SECRET is missing or left at placeholder. */
export function getJwtSecretString(): string {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret === "your-secret-key") {
    throw new Error(
      "JWT_SECRET is not configured. Set a strong random JWT_SECRET environment variable."
    );
  }
  return secret;
}

// ─── Session Cookies ─────────────────────────────────────────────────────────

export const SESSION_COOKIE = "token";
export const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60; // 1 week
export const SESSION_MAX_AGE_SECONDS = SESSION_TTL_SECONDS;

export function sessionCookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  };
}

export function attachSessionCookie(res: NextResponse, token?: string): NextResponse {
  if (token) {
    res.cookies.set(SESSION_COOKIE, token, sessionCookieOptions());
  } else {
    res.cookies.set(SESSION_COOKIE, "", { ...sessionCookieOptions(), maxAge: 0 });
  }
  return res;
}

// ─── Plan Selection Cookie Token ─────────────────────────────────────────────

const PLAN_SELECTION_PURPOSE = "plan-selection";
export const PLAN_SELECTION_COOKIE = "plan_selection";
const PLAN_SELECTION_MAX_AGE = 2 * 60 * 60;

function planSelectionSecretKey() {
  return new TextEncoder().encode(getJwtSecretString());
}

export async function signPlanSelectionToken(userId: number): Promise<string> {
  return new SignJWT({ userId, purpose: PLAN_SELECTION_PURPOSE })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${PLAN_SELECTION_MAX_AGE}s`)
    .sign(planSelectionSecretKey());
}

export async function verifyPlanSelectionToken(token: string): Promise<number> {
  const { payload } = await jwtVerify(token, planSelectionSecretKey());
  if (payload.purpose !== PLAN_SELECTION_PURPOSE || typeof payload.userId !== "number") {
    throw new Error("Invalid plan selection token");
  }
  return payload.userId;
}

export function attachPlanSelectionCookie(res: NextResponse, token: string): NextResponse {
  res.cookies.set(PLAN_SELECTION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: PLAN_SELECTION_MAX_AGE,
  });
  return res;
}

export function clearPlanSelectionCookie(res: NextResponse): NextResponse {
  res.cookies.set(PLAN_SELECTION_COOKIE, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  return res;
}

// ─── Sessions (DB-backed AuthSession + JWT) ──────────────────────────────────

export type SessionPayload = {
  userId: number;
  email: string;
  name: string;
  organizationId: number;
  orgRole: string;
  platformRole: string | null;
  planCode: string | null;
};

type JwtClaims = {
  id?: number;
  userId?: number;
  email?: string;
  name?: string;
  sid?: string;
};

function getBearerToken(req?: Request): string | null {
  if (req) {
    const header = req.headers.get("authorization");
    if (header?.startsWith("Bearer ")) return header.slice(7);
  }
  return null;
}

export async function createSession(
  payload: {
    userId: number;
    email: string;
    name: string;
    organizationId: number;
    orgRole: string;
    orgStatus: string;
    platformRole?: string | null;
  },
  meta?: { ip?: string | null; userAgent?: string | null }
): Promise<{ token: string; sessionId: string }> {
  const sessionId = randomUUID();

  await prisma.authSession.create({
    data: {
      id: sessionId,
      userId: payload.userId,
      organizationId: payload.organizationId,
      ipAddress: meta?.ip ?? null,
      userAgent: meta?.userAgent?.slice(0, 300) ?? null,
      expiresAt: new Date(Date.now() + SESSION_TTL_SECONDS * 1000),
    },
  });

  try {
    await prisma.authSession.deleteMany({
      where: { userId: payload.userId, expiresAt: { lt: new Date() } },
    });
  } catch {
    // non-fatal
  }

  const token = jwt.sign(
    {
      id: payload.userId,
      userId: payload.userId,
      email: payload.email,
      name: payload.name,
      sid: sessionId,
    },
    getJwtSecretString(),
    { expiresIn: SESSION_TTL_SECONDS }
  );

  return { token, sessionId };
}

export function verifySessionToken(token: string): JwtClaims | null {
  try {
    return jwt.verify(token, getJwtSecretString()) as JwtClaims;
  } catch {
    return null;
  }
}

export async function revokeSession(sessionId: string) {
  try {
    await prisma.authSession.updateMany({
      where: { id: sessionId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  } catch {
    // non-fatal
  }
}

export async function revokeAllUserSessions(userId: number) {
  try {
    await prisma.authSession.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  } catch {
    // non-fatal
  }
}

/** Resolve org-scoped session from Bearer header (with cookie fallback) or httpOnly `token` cookie. */
export async function getSession(req?: Request): Promise<SessionPayload | null> {
  let token = getBearerToken(req);

  if (token && !verifySessionToken(token)) {
    token = null;
  }

  if (!token) {
    try {
      const cookieStore = await cookies();
      token = cookieStore.get(SESSION_COOKIE)?.value ?? null;
    } catch {
      // cookies() unavailable outside request context
    }
  }

  if (!token) return null;

  const claims = verifySessionToken(token);
  if (!claims) return null;

  const userId = claims.userId ?? claims.id;
  if (!userId || !claims.email || !claims.sid) return null;

  const authSession = await prisma.authSession.findUnique({
    where: { id: claims.sid },
    select: { userId: true, revokedAt: true, expiresAt: true, lastSeenAt: true },
  });
  if (!authSession || authSession.revokedAt || authSession.expiresAt.getTime() < Date.now()) {
    return null;
  }

  if (Date.now() - authSession.lastSeenAt.getTime() > 5 * 60 * 1000) {
    try {
      await prisma.authSession.update({
        where: { id: claims.sid },
        data: { lastSeenAt: new Date() },
      });
    } catch {
      // non-fatal
    }
  }

  const membership = await prisma.organizationMember.findFirst({
    where: { userId },
    orderBy: { id: "asc" },
    select: { organizationId: true, role: true },
  });
  if (!membership) return null;

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { email: true, platformRole: true, status: true, isApproved: true },
  });
  if (!user || user.email.toLowerCase() !== claims.email.toLowerCase() || !user.isApproved) {
    return null;
  }

  const userStatus = user.status?.toUpperCase() || "";
  const allowedPending =
    userStatus.startsWith("PENDING_2FA_") ||
    userStatus.startsWith("PENDING_PASSWORD_RESET_");
  if (userStatus !== "ACTIVE" && !allowedPending) return null;

  const org = await prisma.organization.findUnique({
    where: { id: membership.organizationId },
    select: {
      status: true,
      subscription: { select: { plan: { select: { code: true } } } },
    },
  });
  if (!org || org.status === "suspended") return null;

  return {
    userId,
    email: user.email,
    name: claims.name ?? "",
    organizationId: membership.organizationId,
    orgRole: membership.role,
    platformRole: user.platformRole,
    planCode: org.subscription?.plan.code ?? null,
  };
}

export function requireSession(session: SessionPayload | null): SessionPayload {
  if (!session) throw new Error("Unauthorized");
  return session;
}

export function isSuperAdmin(session: SessionPayload): boolean {
  return session.platformRole === "SUPER_ADMIN";
}

// ─── Route Auth Guards ───────────────────────────────────────────────────────

export type AuthGuardResult =
  | { session: SessionPayload; error: null }
  | { session: null; error: NextResponse };

export async function requireApiSession(req: Request): Promise<AuthGuardResult> {
  const session = await getSession(req);
  if (!session) {
    return {
      session: null,
      error: NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 }),
    };
  }
  return { session, error: null };
}

export async function requireSuperAdmin(req: Request): Promise<AuthGuardResult> {
  const auth = await requireApiSession(req);
  if (auth.error) return auth;
  if (!isSuperAdmin(auth.session)) {
    return {
      session: null,
      error: NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 }),
    };
  }
  return auth;
}

export function requireCronSecret(req: Request): NextResponse | null {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    console.error(
      "CRON_SECRET is not configured — refusing to run cron endpoint. Set CRON_SECRET in your environment."
    );
    return NextResponse.json(
      { success: false, error: "Cron endpoint not configured (missing CRON_SECRET)." },
      { status: 503 }
    );
  }

  const auth = req.headers.get("authorization") ?? "";
  if (auth !== `Bearer ${secret}` && auth !== secret) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }
  return null;
}

// ─── RBAC & Subscription Plan Permission Enforcement ─────────────────────────

const DEFAULT_ROLE_PERMISSIONS: Record<RoleName, string[]> = {
  Customer: ["view_activity", "view_map", "view_dashboard", "view_shipments"],
  Vendor: ["view_activity", "view_dashboard", "view_shipments", "update_status"],
  Employee: [
    "view_activity",
    "view_analytics",
    "view_dashboard",
    "view_shipments",
    "create_shipment",
    "edit_shipment",
    "update_status",
    "view_customers",
    "view_vendors",
  ],
  Admin: [
    "view_activity",
    "view_analytics",
    "view_kpis",
    "view_map",
    "view_revenue",
    "view_dashboard",
    "view_shipments",
    "create_shipment",
    "edit_shipment",
    "delete_shipment",
    "bulk_delete",
    "export_shipments",
    "update_status",
    "view_customers",
    "manage_customers",
    "view_vendors",
    "manage_vendors",
    "view_config",
    "manage_statuses",
    "manage_services",
    "manage_hscodes",
    "manage_billing",
  ],
  "Super Admin": [
    "view_activity",
    "view_analytics",
    "view_kpis",
    "view_map",
    "view_revenue",
    "view_dashboard",
    "view_shipments",
    "create_shipment",
    "edit_shipment",
    "delete_shipment",
    "bulk_delete",
    "export_shipments",
    "update_status",
    "view_customers",
    "manage_customers",
    "view_vendors",
    "manage_vendors",
    "view_config",
    "manage_statuses",
    "manage_services",
    "manage_hscodes",
    "manage_billing",
  ],
};

/**
 * Evaluate plan gating + per-org role permissions against an already-resolved session.
 * Avoids repeating getSession() when called inside createHandler / withAuth.
 */
export async function checkPermissionForSession(
  session: SessionPayload,
  permissionCode: string
): Promise<NextResponse | null> {
  if (isSuperAdmin(session)) return null;

  if (session.organizationId > 1) {
    const plan = await getOrgPlan(session.organizationId);
    if (plan) {
      const isTrialExpired =
        plan.subscriptionStatus === "trialing" &&
        Boolean(plan.trialEndsAt) &&
        plan.trialEndsAt!.getTime() < Date.now();
      const isSubscriptionInactive =
        plan.subscriptionStatus === "past_due" || plan.subscriptionStatus === "canceled";

      if (isTrialExpired || isSubscriptionInactive) {
        const isWriteAction =
          permissionCode.startsWith("manage_") ||
          permissionCode.startsWith("create_") ||
          permissionCode.startsWith("edit_") ||
          permissionCode.startsWith("delete_") ||
          permissionCode === "bulk_delete";
        if (isWriteAction) {
          return NextResponse.json(
            {
              success: false,
              error: "limit_exceeded",
              reason: isTrialExpired ? "trial_expired" : "subscription_inactive",
              message: isTrialExpired
                ? "Your free trial has ended. Choose a plan to continue."
                : "Your subscription is inactive. Please update billing to continue.",
            },
            { status: 402 }
          );
        }
      }

      if (
        (permissionCode === "view_revenue" || permissionCode === "manage_billing") &&
        plan.features.accounts !== true
      ) {
        return NextResponse.json(
          {
            success: false,
            error: `Forbidden: Current plan "${plan.name}" does not support accounting/billing features.`,
          },
          { status: 403 }
        );
      }

      if (permissionCode === "bulk_delete" && plan.features.bulkUpload !== true) {
        return NextResponse.json(
          {
            success: false,
            error: `Forbidden: Current plan "${plan.name}" does not support bulk upload/delete features.`,
          },
          { status: 403 }
        );
      }
    }
  }

  if (session.orgRole === "OWNER") return null;

  try {
    const [orgSetting, globalSetting] = await Promise.all([
      prisma.appSetting.findUnique({
        where: { key: `org${session.organizationId}:settings_role_permissions` },
      }),
      prisma.appSetting.findUnique({
        where: { key: "settings_role_permissions" },
      }),
    ]);

    let permissionsMapping: Record<string, string[]> = DEFAULT_ROLE_PERMISSIONS;
    const setting = orgSetting ?? globalSetting;
    if (setting) {
      try {
        permissionsMapping = JSON.parse(setting.value);
      } catch (e) {
        console.error("Error parsing settings_role_permissions:", e);
      }
    }

    const roleName = resolveRoleName(session.orgRole, session.platformRole);
    const userPermissions = permissionsMapping[roleName] || [];
    if (userPermissions.includes(permissionCode)) return null;

    return NextResponse.json(
      { success: false, error: `Forbidden: Insufficient permissions (${permissionCode})` },
      { status: 403 }
    );
  } catch (error) {
    console.error("Database error checking permissions:", error);
    return NextResponse.json(
      { success: false, error: "Internal server error during permissions check" },
      { status: 500 }
    );
  }
}

export async function requirePermission(
  req: Request,
  permissionCode: string
): Promise<AuthGuardResult> {
  const auth = await requireApiSession(req);
  if (auth.error) return auth;

  const denied = await checkPermissionForSession(auth.session, permissionCode);
  if (denied) return { session: null, error: denied };
  return auth;
}

// ─── Organization Membership & Signup Helpers ────────────────────────────────

export function slugify(name: string): string {
  return (
    name
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || "org"
  );
}

export async function uniqueSlug(base: string): Promise<string> {
  const slug = slugify(base);
  let suffix = 0;
  while (true) {
    const candidate = suffix === 0 ? slug : `${slug}-${suffix}`;
    const taken = await prisma.organization.findUnique({ where: { slug: candidate } });
    if (!taken) return candidate;
    suffix++;
  }
}

export type ResolvedMembership = {
  organizationId: number;
  orgRole: string;
  orgStatus: string;
  orgName: string;
  orgSlug: string;
};

export async function resolveMembership(userId: number): Promise<ResolvedMembership | null> {
  const membership = await prisma.organizationMember.findFirst({
    where: { userId },
    orderBy: { id: "asc" },
    include: {
      organization: { select: { id: true, name: true, slug: true, status: true } },
    },
  });

  if (membership) {
    return {
      organizationId: membership.organizationId,
      orgRole: membership.role,
      orgStatus: membership.organization.status,
      orgName: membership.organization.name,
      orgSlug: membership.organization.slug,
    };
  }

  const defaultOrg = await prisma.organization.findUnique({ where: { slug: "pss-default" } });
  if (!defaultOrg) return null;

  const created = await prisma.organizationMember.create({
    data: { userId, organizationId: defaultOrg.id, role: "OWNER" },
    include: {
      organization: { select: { id: true, name: true, slug: true, status: true } },
    },
  });

  return {
    organizationId: created.organizationId,
    orgRole: created.role,
    orgStatus: created.organization.status,
    orgName: created.organization.name,
    orgSlug: created.organization.slug,
  };
}

export async function createOrganizationForSignup(
  companyName: string,
  userId: number,
  planCode = "trial",
  currency = "PKR"
): Promise<{ id: number; slug: string }> {
  const slug = await uniqueSlug(companyName);
  const plan =
    (await prisma.plan.findUnique({ where: { code: planCode } })) ??
    (await prisma.plan.findUnique({ where: { code: "trial" } })) ??
    (await prisma.plan.findUnique({ where: { code: "starter" } }));
  if (!plan) throw new Error("No subscription plans configured");

  const isTrialPlan = plan.code === "trial";
  const trialDays = resolvePlanTrialDays(plan, 7);
  const trialEndsAt = isTrialPlan ? new Date() : null;
  if (trialEndsAt) trialEndsAt.setDate(trialEndsAt.getDate() + trialDays);

  const org = await prisma.organization.create({
    data: {
      name: companyName.trim(),
      slug,
      status: isTrialPlan ? "trial" : "pending",
      currency,
      subscription: {
        create: {
          planId: plan.id,
          status: isTrialPlan ? "trialing" : "pending",
          trialEndsAt,
        },
      },
      members: { create: { userId, role: "OWNER" } },
    },
  });

  try {
    await prisma.chartOfAccount.createMany({
      data: defaultAccounts.map((account) => ({
        ...account,
        organizationId: org.id,
        isActive: true,
      })),
    });
  } catch (err) {
    console.error("Failed to seed default accounts during signup:", err);
  }

  return { id: org.id, slug: org.slug };
}
