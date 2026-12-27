import { prisma } from "@/lib/prisma";
import { createHandler, fail, ok } from "@/lib/api/handler";
import { audit } from "@/lib/audit";
import { assertTransition, PAYMENT_PROOF_STATUS_MACHINE } from "@/lib/stateMachines";

export const PATCH = createHandler(
  { auth: "superAdmin", parseIdParam: "id", errorMessage: "Failed to update payment proof" },
  async ({ req, session, id }) => {
    const body = await req.json().catch(() => ({}));
    const { status, months = 1, notes = "" } = body;
    if (status !== "approved" && status !== "rejected") {
      return fail("Status must be 'approved' or 'rejected'", 400);
    }

    const proof = await prisma.paymentProof.findUnique({
      where: { id },
      include: {
        organization: { select: { id: true, status: true, subscription: { select: { id: true, currentPeriodEnd: true } } } },
        plan: true,
      },
    });
    if (!proof) return fail("Payment proof not found", 404);
    assertTransition(PAYMENT_PROOF_STATUS_MACHINE, proof.status, status);

    if (status === "approved") {
      const activeMonths = Number.isFinite(months) && months > 0 ? Math.floor(months) : 1;
      const existingEnd = proof.organization.subscription?.currentPeriodEnd;
      const baseDate = existingEnd && existingEnd.getTime() > Date.now() ? new Date(existingEnd) : new Date();
      baseDate.setMonth(baseDate.getMonth() + activeMonths);

      await prisma.subscription.upsert({
        where: { organizationId: proof.organizationId },
        update: { status: "active", currentPeriodEnd: baseDate, planId: proof.planId },
        create: { organizationId: proof.organizationId, planId: proof.planId, status: "active", currentPeriodEnd: baseDate },
      });
      await prisma.organization.update({ where: { id: proof.organizationId }, data: { status: "active" } });
    }

    const updatedProof = await prisma.paymentProof.update({
      where: { id },
      data: { status, notes: notes || null },
      include: { organization: { select: { name: true } }, plan: { select: { name: true } } },
    });

    await audit(
      session, req,
      status === "approved" ? "billing.payment_proof_approved" : "billing.payment_proof_rejected",
      "PaymentProof", id,
      { organizationId: proof.organizationId, planId: proof.planId, amount: proof.amount, months: status === "approved" ? Math.floor(months) || 1 : undefined }
    );
    return ok({ success: true, proof: updatedProof });
  }
);
