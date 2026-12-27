import { prisma } from "@/lib/prisma";
import { createHandler, fail, ok } from "@/lib/api/handler";
import { isSuperAdmin, revokeAllUserSessions } from "@/lib/core/auth";
import { audit } from "@/lib/audit";
import { assertTransition, normalizeUserStatus, USER_STATUS_MACHINE } from "@/lib/stateMachines";

const findOrgUser = (id: number, organizationId: number) =>
  prisma.user.findFirst({ where: { id, memberships: { some: { organizationId } } } });

export const PUT = createHandler(
  { roles: ["OWNER"], parseIdParam: "id", errorMessage: "Failed to update user" },
  async ({ req, session, orgId, id }) => {
    if (id === session.userId) {
      return fail("Forbidden: You cannot edit your own account details or role here.", 400);
    }
    const existing = await findOrgUser(id, orgId);
    if (!existing) return fail("User not found or not in your organization", 404);

    const { role, status, name, email } = await req.json();
    const nextStatus = status ? String(status).toUpperCase() : undefined;
    if (nextStatus && normalizeUserStatus(existing.status ?? "") !== null) {
      assertTransition(USER_STATUS_MACHINE, existing.status, nextStatus, { allowSelf: true });
    }
    const updatedUser = await prisma.user.update({
      where: { id },
      data: {
        ...(role && { role }),
        ...(nextStatus && { status: nextStatus }),
        ...(name && { name }),
        ...(email && { email }),
      },
      select: { id: true, name: true, email: true, role: true, status: true, createdAt: true },
    });

    const newStatus = updatedUser.status?.toUpperCase() || "";
    if (newStatus !== "ACTIVE" && !newStatus.startsWith("PENDING_")) {
      await revokeAllUserSessions(id);
      await audit(session, req, "user.deactivated", "User", id, { status: newStatus });
    }
    return ok(updatedUser);
  }
);

export const DELETE = createHandler(
  { roles: ["OWNER"], parseIdParam: "id", errorMessage: "Failed to delete user" },
  async ({ req, session, orgId, id }) => {
    if (id === session.userId) return fail("Forbidden: You cannot delete your own account.", 400);
    const existing = await findOrgUser(id, orgId);
    if (!existing) return fail("User not found or not in your organization", 404);

    if (isSuperAdmin(session)) {
      await revokeAllUserSessions(id);
      await audit(session, req, "user.deleted", "User", id, { email: existing.email });
      await prisma.user.delete({ where: { id } });
      return ok({ message: "User deleted successfully" });
    }

    const membership = await prisma.organizationMember.findFirst({ where: { userId: id, organizationId: orgId } });
    if (!membership) return fail("User is not a member of your organization", 404);
    if (membership.role === "OWNER") {
      const owners = await prisma.organizationMember.count({ where: { organizationId: orgId, role: "OWNER" } });
      if (owners <= 1) return fail("Cannot remove the only owner of the organization.", 400);
    }

    await prisma.organizationMember.delete({ where: { id: membership.id } });
    return ok({ message: "User removed from organization successfully" });
  }
);
