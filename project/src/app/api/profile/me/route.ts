import { prisma } from "@/lib/prisma";
import { createHandler, fail, ok } from "@/lib/api/handler";

const PROFILE_SELECT = {
  id: true, name: true, email: true, role: true,
  status: true, createdAt: true, phone: true, address: true,
} as const;

async function resolveOrgRole(userId: number, organizationId: number, fallback: string) {
  const m = await prisma.organizationMember.findFirst({
    where: { userId, organizationId },
    select: { role: true },
  });
  return m?.role || fallback;
}

export const GET = createHandler(
  { auth: "session", errorMessage: "Failed to fetch profile" },
  async ({ session, orgId }) => {
    const user = await prisma.user.findUnique({ where: { id: session.userId }, select: PROFILE_SELECT });
    if (!user) return fail("User not found", 404);
    const orgRole = await resolveOrgRole(session.userId, orgId, session.orgRole);
    return ok({ ...user, orgRole, isOwner: orgRole === "OWNER" });
  }
);

export const PUT = createHandler(
  { auth: "session", errorMessage: "Failed to update profile" },
  async ({ req, session, orgId }) => {
    const { name, phone, address } = await req.json();
    const updatedUser = await prisma.user.update({
      where: { id: session.userId },
      data: {
        ...(name !== undefined && { name }),
        ...(phone !== undefined && { phone }),
        ...(address !== undefined && { address }),
      },
      select: PROFILE_SELECT,
    });
    const orgRole = await resolveOrgRole(session.userId, orgId, session.orgRole);
    return ok({ ...updatedUser, orgRole, isOwner: orgRole === "OWNER" });
  }
);
