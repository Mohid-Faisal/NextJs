import { prisma } from "@/lib/prisma";
import { createHandler, fail, ok } from "@/lib/api/handler";
import { clearPlanSelectionCookie } from "@/lib/core/auth";
import { sendUserApprovalEmail } from "@/lib/email";
import { defaultAccounts } from "@/lib/accounts/defaultAccounts";
import { resolvePlanTrialDays } from "@/lib/planPricing";
import { createSignupPaymentProof, resolvePendingPlanSelectionOwner } from "@/lib/billing/safepay";

const msgFail = (message: string, status: number) => fail(message, status, { message });

export const POST = createHandler(
  { auth: "none", errorMessage: "Internal server error" },
  async ({ req }) => {
    const body = await req.json();
    const { planCode, paymentMethod, referenceId, receiptUrl, billingCycle } = body;
    if (!planCode) return msgFail("Missing required fields: planCode", 400);

    const auth = await resolvePendingPlanSelectionOwner(req, body);
    if (auth.error) return msgFail(auth.error.message, auth.error.status);
    const { user, organizationId } = auth;

    const plan = await prisma.plan.findUnique({ where: { code: planCode } });
    if (!plan) return msgFail(`Plan with code "${planCode}" not found.`, 404);

    const isTrial = plan.code === "trial";
    const trialEndsAt = isTrial ? new Date(Date.now() + resolvePlanTrialDays(plan, 7) * 24 * 60 * 60 * 1000) : null;
    const subStatus = isTrial ? "trialing" : "pending";

    await prisma.subscription.upsert({
      where: { organizationId },
      update: { planId: plan.id, status: subStatus, trialEndsAt },
      create: { organizationId, planId: plan.id, status: subStatus, trialEndsAt },
    });
    await prisma.organization.update({
      where: { id: organizationId },
      data: { status: isTrial ? "trial" : "pending" },
    });

    try {
      if ((await prisma.chartOfAccount.count({ where: { organizationId } })) === 0) {
        await prisma.chartOfAccount.createMany({
          data: defaultAccounts.map((a) => ({ ...a, organizationId, isActive: true })),
        });
      }
    } catch (err) {
      console.error("Failed to seed default accounts during plan upgrade:", err);
    }

    if (paymentMethod && referenceId) {
      await createSignupPaymentProof({ organizationId, plan, billingCycle, paymentMethod, referenceId, receiptUrl });
    }

    if (isTrial || (paymentMethod && referenceId)) {
      await prisma.user.update({ where: { id: user.id }, data: { status: "PENDING_APPROVAL" } });
      try {
        await sendUserApprovalEmail({
          userName: user.name,
          userEmail: user.email,
          approvalUrl: `${process.env.NEXT_PUBLIC_APP_URL}/dashboard/users/approve/${user.id}`,
        });
      } catch (emailError) {
        console.error("Failed to send approval email during plan update:", emailError);
      }
    }

    return clearPlanSelectionCookie(ok({ success: true, message: "Subscription plan updated successfully." }));
  }
);
