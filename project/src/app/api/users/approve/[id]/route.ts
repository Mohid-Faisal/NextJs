import { prisma } from "@/lib/prisma";
import { createHandler, fail, ok } from "@/lib/api/handler";
import { sendUserApprovedEmail } from "@/lib/email";
import { audit } from "@/lib/audit";
import { assertTransition, USER_STATUS_MACHINE } from "@/lib/stateMachines";

export const POST = createHandler(
  { auth: "superAdmin", parseIdParam: "id", errorMessage: "Failed to approve user" },
  async ({ req, session, id }) => {
    const existingUser = await prisma.user.findUnique({ where: { id } });
    if (!existingUser) return fail("User not found", 404);
    if (existingUser.isApproved) return fail("User is already approved", 400);
    assertTransition(USER_STATUS_MACHINE, existingUser.status, "ACTIVE", { allowSelf: true });

    const updatedUser = await prisma.user.update({
      where: { id },
      data: { isApproved: true, status: "ACTIVE", approvedAt: new Date(), approvedBy: session.userId },
      select: { id: true, name: true, email: true, role: true, status: true, isApproved: true, createdAt: true },
    });

    await audit(session, req, "user.approved", "User", updatedUser.id, { email: updatedUser.email });
    try {
      await sendUserApprovedEmail(updatedUser.email, updatedUser.name);
    } catch (emailError) {
      console.error("Failed to send approval confirmation email:", emailError);
    }
    return ok(updatedUser);
  }
);
