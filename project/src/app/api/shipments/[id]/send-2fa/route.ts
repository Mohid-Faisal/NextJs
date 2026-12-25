import { randomInt } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { createHandler, fail, HttpError, ok } from "@/lib/api/handler";
import { orgWhere } from "@/lib/core/tenant";
import { send2FACodeEmail } from "@/lib/email";
import { verifyUserPassword } from "@/lib/shipments/shipmentService";

export const POST = createHandler(
  { parseIdParam: "id" },
  async ({ req, session, id }) => {
    const body = (await req.json()) as { password?: string };
    const user = await verifyUserPassword(session.userId, body.password, "Password is required");

    const shipment = await prisma.shipment.findFirst({
      where: orgWhere(session, { id }),
      select: { id: true },
    });
    if (!shipment) throw new HttpError(404, "Shipment not found");

    const verificationCode = randomInt(100000, 1000000).toString();
    await prisma.user.update({
      where: { id: user.id },
      data: { status: `PENDING_2FA_${verificationCode}_${Date.now()}` },
    });

    try {
      await send2FACodeEmail(user.email, user.name, verificationCode);
      return ok({
        success: true,
        message: "Verification code sent successfully",
        expiresIn: "10 minutes",
      });
    } catch (emailError) {
      console.error("Error sending 2FA email:", emailError);
      await prisma.user.update({
        where: { id: user.id },
        data: { status: "ACTIVE" },
      });
      return fail("Failed to send verification code. Please try again.", 500);
    }
  }
);
