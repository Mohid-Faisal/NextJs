import { randomInt } from "node:crypto";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { createHandler, fail, ok } from "@/lib/api/handler";
import { sendPasswordResetCodeEmail } from "@/lib/email";
import { getClientIp, rateLimit, rateLimitResponse } from "@/lib/rateLimit";
import { validatePasswordStrength } from "@/lib/billing/safepay";

const CODE_TTL_MS = 10 * 60 * 1000;
const msgFail = (message: string, status = 400) => fail(message, status, { message });

export const POST = createHandler(
  { auth: "none", errorMessage: "Failed to process reset request." },
  async ({ req }) => {
    const ipLimit = rateLimit(`pwreset:ip:${getClientIp(req)}`, 5, 60 * 60 * 1000);
    if (!ipLimit.allowed) return rateLimitResponse(ipLimit);

    const { email } = await req.json();
    if (!email) return msgFail("Email is required.");

    const normalizedEmail = String(email).trim().toLowerCase();
    const emailLimit = rateLimit(`pwreset:email:${normalizedEmail}`, 3, 60 * 60 * 1000);
    if (!emailLimit.allowed) return rateLimitResponse(emailLimit);

    const user = await prisma.user.findUnique({ where: { email: normalizedEmail } });
    if (user) {
      const code = randomInt(100000, 1000000).toString();
      await prisma.user.update({
        where: { id: user.id },
        data: { status: `PENDING_PASSWORD_RESET_${code}_${Date.now() + CODE_TTL_MS}` },
      });
      try {
        await sendPasswordResetCodeEmail(user.email, user.name, code);
      } catch (emailError) {
        console.error("Failed to send password reset email:", emailError);
        await prisma.user.update({ where: { id: user.id }, data: { status: "ACTIVE" } });
      }
    }

    return ok({ success: true, message: "If an account with that email exists, a reset code has been sent." });
  }
);

export const PATCH = createHandler(
  { auth: "none", errorMessage: "Failed to reset password." },
  async ({ req }) => {
    const confirmLimit = rateLimit(`pwreset-confirm:ip:${getClientIp(req)}`, 10, 60 * 60 * 1000);
    if (!confirmLimit.allowed) return rateLimitResponse(confirmLimit);

    const { email, code, password } = await req.json();
    if (!email || !code || !password) return msgFail("Email, verification code and new password are required.");

    const pwErr = validatePasswordStrength(String(password));
    if (pwErr) return msgFail(pwErr);

    const user = await prisma.user.findUnique({ where: { email: String(email).trim().toLowerCase() } });
    if (!user || !user.status?.startsWith("PENDING_PASSWORD_RESET_")) {
      return msgFail("Invalid or expired reset code.");
    }

    const codeLimit = rateLimit(`pwreset-code:${user.id}`, 6, CODE_TTL_MS);
    if (!codeLimit.allowed) return rateLimitResponse(codeLimit);

    const parts = user.status.split("_");
    const storedCode = parts[3];
    const expiry = parseInt(parts[4], 10);
    if (!storedCode || storedCode !== String(code).trim()) return msgFail("Invalid or expired reset code.");

    if (Date.now() > expiry) {
      await prisma.user.update({ where: { id: user.id }, data: { status: "ACTIVE" } });
      return msgFail("Reset code has expired. Please request a new one.");
    }

    const hashedPassword = await bcrypt.hash(String(password), 12);
    await prisma.user.update({ where: { id: user.id }, data: { password: hashedPassword, status: "ACTIVE" } });
    return ok({ success: true, message: "Password reset successful." });
  }
);
