import { prisma } from "@/lib/prisma";
import { createHandler, ok } from "@/lib/api/handler";

export const GET = createHandler(
  { auth: "superAdmin", errorMessage: "Failed to list pending approvals" },
  async () => {
    const users = await prisma.user.findMany({
      where: {
        isApproved: false,
        OR: [{ status: "PENDING_APPROVAL" }, { status: "PENDING" }, { status: "PENDING_PLAN_SELECTION" }],
      },
      orderBy: { createdAt: "desc" },
      select: {
        id: true, name: true, email: true, status: true, createdAt: true,
        memberships: { select: { role: true, organization: { select: { id: true, name: true, slug: true, status: true } } } },
      },
    });

    return ok({
      success: true,
      users: users.map((u) => ({
        id: u.id,
        name: u.name,
        email: u.email,
        status: u.status.startsWith("PENDING_VERIFICATION_") ? "PENDING_VERIFICATION" : u.status,
        createdAt: u.createdAt,
        organizations: u.memberships.map((m) => ({ ...m.organization, role: m.role })),
      })),
    });
  }
);
