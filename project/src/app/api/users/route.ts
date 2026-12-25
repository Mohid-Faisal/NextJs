import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { createHandler, fail, ok } from "@/lib/api/handler";
import { sendEmployeeInvitationEmail } from "@/lib/email";
import { checkMemberLimit } from "@/lib/billing/usage";

export const GET = createHandler(
  { roles: ["OWNER"], errorMessage: "Failed to fetch users" },
  async ({ orgId }) => {
    const users = await prisma.user.findMany({
      where: { memberships: { some: { organizationId: orgId } } },
      select: {
        id: true, name: true, email: true, role: true, status: true, isApproved: true, createdAt: true, lastLoginAt: true,
        memberships: { where: { organizationId: orgId }, select: { role: true } },
      },
      orderBy: { createdAt: "desc" },
    });

    return ok(
      users.map((u) => {
        const mRole = u.memberships?.[0]?.role?.toUpperCase();
        const role = mRole
          ? mRole === "OWNER" || mRole === "ADMIN"
            ? "Admin"
            : mRole === "STAFF" || mRole === "ACCOUNTANT"
              ? "Employee"
              : u.memberships[0].role
          : u.role;
        return {
          id: u.id, name: u.name, email: u.email, role, status: u.status,
          isApproved: u.isApproved, createdAt: u.createdAt, lastLoginAt: u.lastLoginAt,
        };
      })
    );
  }
);

export const POST = createHandler(
  { roles: ["OWNER"], errorMessage: "Failed to create user" },
  async ({ req, orgId }) => {
    const limit = await checkMemberLimit(orgId);
    if (limit.exceeded) {
      return fail(
        `Member limit reached. Your subscription plan ("${limit.planName}") allows up to ${limit.maxUsers} team members.`,
        403
      );
    }

    const { name, email, password, role } = await req.json();
    if (!name || !email || !password || !role) return fail("Missing required fields", 400);

    const normalizedEmail = String(email).trim().toLowerCase();
    if (await prisma.user.findUnique({ where: { email: normalizedEmail } })) {
      return fail("User with this email already exists", 409);
    }

    const hashedPassword = await bcrypt.hash(String(password), 12);
    const org = await prisma.organization.findUnique({ where: { id: orgId }, select: { name: true } });

    const user = await prisma.$transaction(async (tx) => {
      const u = await tx.user.create({
        data: { name, email: normalizedEmail, password: hashedPassword, role, status: "ACTIVE", isApproved: true },
        select: { id: true, name: true, email: true, role: true, status: true, isApproved: true, createdAt: true },
      });
      await tx.organizationMember.create({ data: { organizationId: orgId, userId: u.id, role } });
      return u;
    });

    try {
      await sendEmployeeInvitationEmail({
        employeeName: user.name,
        employeeEmail: user.email,
        initialPassword: String(password),
        loginUrl: `${process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"}/auth/login`,
        organizationName: org?.name || "our platform",
      });
    } catch (emailError) {
      console.error("Failed to send employee invitation email:", emailError);
    }

    return ok(user, 201);
  }
);
