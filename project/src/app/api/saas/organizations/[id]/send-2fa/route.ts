import { randomInt } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { createHandler, fail, ok, verifyCallerPassword } from "@/lib/api/handler";
import { send2FACodeEmail } from "@/lib/email";

export const POST = createHandler(
  { auth: "superAdmin", parseIdParam: "id" },
  async ({ req, session, id }) => {
    const body: { password?: string } = await req.json().catch(() => ({}));
    if (!body.password) return fail("Password is required", 400);

    const user = await prisma.user.findUnique({ where: { id: session.userId } });
    if (!user) return fail("User not found", 404);
    if (!(await verifyCallerPassword(session.userId, body.password))) return fail("Incorrect password", 401);

    if (!(await prisma.organization.findUnique({ where: { id }, select: { id: true } }))) {
      return fail("Organization not found", 404);
    }

    const verificationCode = randomInt(100000, 1000000).toString();
    await prisma.user.update({
      where: { id: user.id },
      data: { status: `PENDING_2FA_${verificationCode}_${Date.now()}` },
    });

    try {
      await send2FACodeEmail(user.email, user.name, verificationCode);
      return ok({ success: true, message: "Verification code sent successfully", expiresIn: "10 minutes" });
    } catch (emailError) {
      console.error("Error sending 2FA email:", emailError);
      await prisma.user.update({ where: { id: user.id }, data: { status: "ACTIVE" } });
      return fail("Failed to send verification code. Please try again.", 500);
    }
  }
);
