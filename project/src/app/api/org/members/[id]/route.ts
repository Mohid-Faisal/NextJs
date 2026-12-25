import { prisma } from "@/lib/prisma";
import { createHandler, fail, ok } from "@/lib/api/handler";
import { audit } from "@/lib/audit";

const ASSIGNABLE_ROLES = ["OWNER", "ADMIN", "STAFF", "ACCOUNTANT"];

const loadMember = (id: number, organizationId: number) =>
  prisma.organizationMember.findFirst({ where: { id, organizationId }, select: { id: true, role: true, userId: true } });

const ownerCount = (organizationId: number) =>
  prisma.organizationMember.count({ where: { organizationId, role: "OWNER" } });

export const PATCH = createHandler(
  { roles: ["OWNER", "ADMIN"], parseIdParam: "id", errorMessage: "Failed to update member" },
  async ({ req, session, orgId, id }) => {
    const body = await req.json();
    const role = typeof body.role === "string" ? body.role.trim().toUpperCase() : "";
    if (!ASSIGNABLE_ROLES.includes(role)) return fail(`role must be one of: ${ASSIGNABLE_ROLES.join(", ")}`, 400);
    if (role === "OWNER" && session.orgRole !== "OWNER") {
      return fail("Only owners can assign the OWNER role.", 403);
    }

    const member = await loadMember(id, orgId);
    if (!member) return fail("Member not found", 404);
    if (member.role === "OWNER" && role !== "OWNER" && (await ownerCount(orgId)) <= 1) {
      return fail("Cannot change the role of the only owner.", 400);
    }

    const updated = await prisma.organizationMember.update({
      where: { id },
      data: { role },
      select: { id: true, role: true, userId: true },
    });
    await audit(session, req, "member.role_changed", "OrganizationMember", id, { fromRole: member.role, toRole: role });
    return ok({ success: true, member: updated });
  }
);

export const DELETE = createHandler(
  { roles: ["OWNER", "ADMIN"], parseIdParam: "id", errorMessage: "Failed to remove member" },
  async ({ orgId, id }) => {
    const member = await loadMember(id, orgId);
    if (!member) return fail("Member not found", 404);
    if (member.role === "OWNER" && (await ownerCount(orgId)) <= 1) {
      return fail("Cannot remove the only owner.", 400);
    }
    await prisma.organizationMember.delete({ where: { id } });
    return ok({ success: true });
  }
);
