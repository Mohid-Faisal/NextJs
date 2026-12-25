import { randomInt } from "node:crypto";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { createHandler, fail, ok } from "@/lib/api/handler";
import { sendPassword2FACodeEmail } from "@/lib/email";
import { rateLimit, rateLimitResponse } from "@/lib/rateLimit";
import { validatePasswordStrength } from "@/lib/billing/safepay";

export const POST = createHandler(
  { auth: "session", errorMessage: "Internal server error" },
  async ({ req, session }) => {
    const { action, currentPassword, newPassword, code } = await req.json();
    const user = await prisma.user.findUnique({ where: { id: session.userId } });
    if (!user) return fail("User not found", 404);

    if (action === "send-2fa") {
      if (!currentPassword) return fail("Current password is required", 400);
      const sendLimit = rateLimit(`pwchange-send:${user.id}`, 3, 10 * 60 * 1000);
      if (!sendLimit.allowed) return rateLimitResponse(sendLimit);

      if (!(await bcrypt.compare(String(currentPassword), user.password))) {
        return fail("Incorrect current password", 401);
      }

      const verificationCode = randomInt(100000, 1000000).toString();
      await prisma.user.update({
        where: { id: user.id },
        data: { status: `PENDING_2FA_${verificationCode}_${Date.now()}` },
      });

      try {
        await sendPassword2FACodeEmail(user.email, user.name, verificationCode);
        return ok({ success: true, message: "Verification code sent to your email." });
      } catch {
        await prisma.user.update({ where: { id: user.id }, data: { status: "ACTIVE" } });
        return fail("Failed to send email. Please try again.", 500);
      }
    }

    if (action === "change-password") {
      if (!newPassword || !code) return fail("New password and verification code are required", 400);
      const pwErr = validatePasswordStrength(String(newPassword));
      if (pwErr) return fail(pwErr, 400);
      if (!user.status?.startsWith("PENDING_2FA_")) {
        return fail("No pending 2FA request found. Please request a code first.", 400);
      }

      const codeLimit = rateLimit(`pwchange-code:${user.id}`, 6, 10 * 60 * 1000);
      if (!codeLimit.allowed) return rateLimitResponse(codeLimit);

      const [, , savedCode, savedTimeRaw] = user.status.split("_");
      if (savedCode !== String(code).trim()) return fail("Invalid verification code", 400);

      if (Date.now() - parseInt(savedTimeRaw, 10) > 600000) {
        await prisma.user.update({ where: { id: user.id }, data: { status: "ACTIVE" } });
        return fail("Verification code has expired. Please request a new one.", 400);
      }

      const hashedPassword = await bcrypt.hash(String(newPassword), 12);
      await prisma.user.update({ where: { id: user.id }, data: { password: hashedPassword, status: "ACTIVE" } });
      return ok({ success: true, message: "Password changed successfully" });
    }

    return fail("Invalid action", 400);
  }
);
