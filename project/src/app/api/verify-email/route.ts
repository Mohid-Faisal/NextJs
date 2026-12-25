import { prisma } from "@/lib/prisma";
import { createHandler, fail, ok } from "@/lib/api/handler";
import { attachPlanSelectionCookie, signPlanSelectionToken } from "@/lib/core/auth";
import { sendUserApprovalEmail } from "@/lib/email";
import { getClientIp, rateLimit, rateLimitResponse } from "@/lib/rateLimit";

const msgFail = (message: string, status = 400) => fail(message, status, { message });

export const POST = createHandler(
  { auth: "none", errorMessage: "Internal server error" },
  async ({ req }) => {
    const ipLimit = rateLimit(`verify-email:ip:${getClientIp(req)}`, 20, 10 * 60 * 1000);
    if (!ipLimit.allowed) return rateLimitResponse(ipLimit);

    const { userId, verificationCode } = await req.json();
    const parsedUserId = parseInt(String(userId), 10);
    if (!parsedUserId || isNaN(parsedUserId)) return msgFail("User not found or already verified");

    const attemptLimit = rateLimit(`verify-email:user:${parsedUserId}`, 8, 10 * 60 * 1000);
    if (!attemptLimit.allowed) return rateLimitResponse(attemptLimit);

    const user = await prisma.user.findFirst({
      where: { id: parsedUserId, status: { startsWith: "PENDING_VERIFICATION_" } },
    });
    if (!user) return msgFail("User not found or already verified");

    const statusParts = user.status.split("_");
    if (statusParts.length !== 4) return msgFail("Invalid verification status");
    if (statusParts[2] !== String(verificationCode)) return msgFail("Invalid verification code");
    if (Date.now() > parseInt(statusParts[3], 10)) return msgFail("Verification code has expired");

    const member = await prisma.organizationMember.findFirst({
      where: { userId: parsedUserId, role: "OWNER" },
    });

    if (member) {
      await prisma.user.update({
        where: { id: parsedUserId },
        data: { status: "PENDING_PLAN_SELECTION", isApproved: false, role: "Admin" },
      });
      const planSelectionToken = await signPlanSelectionToken(user.id);
      return attachPlanSelectionCookie(
        ok({
          success: true,
          message: "Email verified successfully! Please select a plan to continue.",
          planSelectionToken,
        }),
        planSelectionToken
      );
    }

    await prisma.user.update({
      where: { id: parsedUserId },
      data: { status: "PENDING_APPROVAL", isApproved: false, role: "USER" },
    });
    try {
      await sendUserApprovalEmail({
        userName: user.name,
        userEmail: user.email,
        approvalUrl: `${process.env.NEXT_PUBLIC_APP_URL}/dashboard/users/approve/${user.id}`,
      });
    } catch (emailError) {
      console.error("Failed to send approval email:", emailError);
    }

    return ok({
      success: true,
      message: "Email verified successfully! Your account is now pending admin approval. You will be notified once approved.",
    });
  }
);
