import { randomInt } from "node:crypto";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { createHandler, fail, ok } from "@/lib/api/handler";
import { escapeHtml } from "@/lib/core/format";
import { renderEmailLayout, sendEmail } from "@/lib/email";
import { checkMemberLimit } from "@/lib/billing/usage";

const ASSIGNABLE_ROLES = ["OWNER", "ADMIN", "STAFF", "ACCOUNTANT"];
export const dynamic = "force-dynamic";

const MEMBER_SELECT = { id: true, role: true, user: { select: { id: true, name: true, email: true, status: true } } } as const;
const formatMember = (m: { id: number; role: string; user: { id: number; name: string; email: string; status: string } }, selfId: number) => ({
  id: m.id, role: m.role, userId: m.user.id, name: m.user.name, email: m.user.email, userStatus: m.user.status, isSelf: m.user.id === selfId,
});

export const GET = createHandler(
  { auth: "session", errorMessage: "Failed to list members" },
  async ({ session, orgId }) => {
    const members = await prisma.organizationMember.findMany({ where: { organizationId: orgId }, orderBy: { id: "asc" }, select: MEMBER_SELECT });
    return ok({ success: true, members: members.map((m) => formatMember(m, session.userId)), role: session.orgRole });
  }
);

export const POST = createHandler(
  { roles: ["OWNER", "ADMIN"], errorMessage: "Failed to add member" },
  async ({ req, session, orgId }) => {
    const limit = await checkMemberLimit(orgId);
    if (limit.exceeded) return fail(`Member limit reached. Your subscription plan ("${limit.planName}") allows up to ${limit.maxUsers} team members.`, 403);

    const body = await req.json();
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const role = typeof body.role === "string" ? body.role.trim().toUpperCase() : "STAFF";
    if (!email) return fail("Email is required", 400);
    if (!ASSIGNABLE_ROLES.includes(role)) return fail(`role must be one of: ${ASSIGNABLE_ROLES.join(", ")}`, 400);

    const [org, existingUser] = await Promise.all([
      prisma.organization.findUnique({ where: { id: orgId }, select: { name: true } }),
      prisma.user.findUnique({ where: { email }, select: { id: true, name: true, email: true, status: true } }),
    ]);
    const orgName = org?.name || "our organization";
    const isNewUser = !existingUser;
    const tempPassword = isNewUser ? `PSS-${randomInt(100000, 1000000)}` : "";
    const user = existingUser ?? await prisma.user.create({
      data: { name: email.split("@")[0], email, password: await bcrypt.hash(tempPassword, 12), status: "ACTIVE", isApproved: true },
      select: { id: true, name: true, email: true, status: true },
    });

    if (await prisma.organizationMember.findUnique({ where: { organizationId_userId: { organizationId: orgId, userId: user.id } }, select: { id: true } })) {
      return fail("This user is already a member of the organization.", 409);
    }
    const member = await prisma.organizationMember.create({ data: { organizationId: orgId, userId: user.id, role }, select: MEMBER_SELECT });

    const loginLink = `${process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"}/auth/login`;
    const safeOrg = escapeHtml(orgName);
    const ctaBtn = `<div style="text-align:center;margin:25px 0;"><a href="${escapeHtml(loginLink)}" style="background-color:#2563eb;color:white;padding:12px 24px;text-decoration:none;border-radius:6px;font-weight:bold;display:inline-block;">${isNewUser ? "Log In Now" : "Log In to Your Account"}</a></div>`;
    try {
      await sendEmail({
        to: email,
        subject: isNewUser ? `You've been invited to join ${orgName} on Courier Express` : `You've been added to ${orgName} on Courier Express`,
        html: renderEmailLayout({
          title: isNewUser ? `Welcome to ${safeOrg}!` : "New Organization Added", titleColor: "#1e3a8a", footer: "",
          body: isNewUser
            ? `<p>Hello,</p><p>You have been invited to join the organization <strong>${safeOrg}</strong> as a <strong>${escapeHtml(role)}</strong> on Courier Express.</p><p>An active account has been pre-created for you. You can log in directly using the temporary credentials below:</p><div style="background-color:#f3f4f6;padding:15px;border-radius:6px;margin:20px 0;"><p style="margin:0 0 8px 0;"><strong>Login URL:</strong> <a href="${escapeHtml(loginLink)}">${escapeHtml(loginLink)}</a></p><p style="margin:0 0 8px 0;"><strong>Username / Email:</strong> ${escapeHtml(email)}</p><p style="margin:0;"><strong>Temporary Password:</strong> <code style="font-size:16px;color:#b91c1c;font-weight:bold;background:#fee2e2;padding:2px 6px;border-radius:4px;">${escapeHtml(tempPassword)}</code></p></div>${ctaBtn}<p style="color:#ef4444;font-size:13px;font-weight:500;">Please log in and change your password immediately under your profile settings.</p>`
            : `<p>Hello,</p><p>You have been added to the organization <strong>${safeOrg}</strong> as a <strong>${escapeHtml(role)}</strong> on Courier Express.</p><p>You can access this workspace immediately by logging into your existing account.</p>${ctaBtn}`,
        }),
      });
    } catch (err) { console.error("Failed to send member notification email:", err); }

    return ok({ success: true, invited: isNewUser, member: formatMember(member, session.userId) });
  }
);
