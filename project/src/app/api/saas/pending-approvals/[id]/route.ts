import { prisma } from "@/lib/prisma";
import { createHandler, fail, ok } from "@/lib/api/handler";

export const DELETE = createHandler(
  { auth: "superAdmin", parseIdParam: "id", errorMessage: "Failed to reject account" },
  async ({ session, id }) => {
    if (id === session.userId) return fail("You cannot reject your own account.", 400);

    const user = await prisma.user.findUnique({
      where: { id },
      select: { id: true, isApproved: true, memberships: { select: { organizationId: true } } },
    });
    if (!user) return fail("User not found", 404);
    if (user.isApproved) return fail("This account is already approved and cannot be rejected here.", 400);

    for (const m of user.memberships) {
      const [memberCount, org] = await Promise.all([
        prisma.organizationMember.count({ where: { organizationId: m.organizationId } }),
        prisma.organization.findUnique({ where: { id: m.organizationId }, select: { id: true, status: true } }),
      ]);
      if (memberCount === 1 && org && (org.status === "trial" || org.status === "pending")) {
        if ((await prisma.shipment.count({ where: { organizationId: m.organizationId } })) === 0) {
          await prisma.organization.delete({ where: { id: m.organizationId } });
        }
      }
    }

    await prisma.user.delete({ where: { id } });
    return ok({ success: true });
  }
);
