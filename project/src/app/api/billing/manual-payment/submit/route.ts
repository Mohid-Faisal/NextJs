import { prisma } from "@/lib/prisma";
import { createHandler, fail, ok } from "@/lib/api/handler";
import { audit } from "@/lib/audit";

export const POST = createHandler(
  { roles: ["OWNER", "ADMIN"], errorMessage: "Failed to submit payment proof" },
  async ({ req, session, orgId }) => {
    const body = await req.json().catch(() => ({}));
    const { planCode, amount, method, referenceId, receiptUrl, billingCycle } = body;
    if (!planCode || !amount || !method || !referenceId) {
      return fail("Missing required fields: planCode, amount, method, referenceId", 400);
    }

    const plan = await prisma.plan.findUnique({ where: { code: planCode } });
    if (!plan) return fail("Unknown plan", 404);

    const numericAmount = parseFloat(amount);
    if (isNaN(numericAmount) || numericAmount <= 0) return fail("Invalid amount", 400);

    const trimmedRef = String(referenceId).trim();
    const existing = await prisma.paymentProof.findFirst({
      where: { organizationId: orgId, referenceId: trimmedRef },
    });
    if (existing) {
      return fail("A payment proof with this transaction reference already exists", 409);
    }

    const org = await prisma.organization.findUnique({ where: { id: orgId }, select: { currency: true } });
    const proof = await prisma.paymentProof.create({
      data: {
        organizationId: orgId,
        planId: plan.id,
        amount: numericAmount,
        currency: org?.currency || "PKR",
        method: String(method).toUpperCase(),
        referenceId: trimmedRef,
        receiptUrl: receiptUrl ? String(receiptUrl).trim() : null,
        status: "pending",
        notes: billingCycle ? `Billing Cycle: ${String(billingCycle).toUpperCase()}` : null,
      },
    });

    await audit(session, req, "billing.payment_proof_submitted", "PaymentProof", proof.id, {
      planCode,
      amount: numericAmount,
      method: proof.method,
      referenceId: trimmedRef,
    });

    return ok({ success: true, proof });
  }
);
