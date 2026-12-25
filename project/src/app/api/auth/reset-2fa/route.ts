import { prisma } from "@/lib/prisma";
import { createHandler, fail, ok } from "@/lib/api/handler";

export const POST = createHandler(
  { auth: "session", errorMessage: "Failed to reset 2FA status" },
  async ({ session }) => {
    const user = await prisma.user.findUnique({ where: { id: session.userId } });
    if (!user) return fail("User not found", 404);
    if (user.status.startsWith("PENDING_2FA_")) {
      await prisma.user.update({ where: { id: user.id }, data: { status: "ACTIVE" } });
    }
    return ok({ success: true });
  }
);
