import { prisma } from "@/lib/prisma";
import { createHandler, fail, ok } from "@/lib/api/handler";

export const POST = createHandler(
  { auth: "superAdmin", parseIdParam: "id", errorMessage: "Failed to mark paid" },
  async ({ req, id }) => {
    const body = await req.json().catch(() => ({}));
    const months = Number.isFinite(body?.months) && body.months > 0 ? Math.floor(body.months) : 1;
    const planCode = typeof body?.planCode === "string" ? body.planCode.trim() : "";

    const org = await prisma.organization.findUnique({
      where: { id },
      select: { id: true, subscription: { select: { id: true } } },
    });
    if (!org) return fail("Organization not found", 404);

    let planId: number | undefined;
    if (planCode) {
      const plan = await prisma.plan.findUnique({ where: { code: planCode } });
      if (!plan) return fail("Unknown plan", 400);
      planId = plan.id;
    }

    const currentPeriodEnd = new Date();
    currentPeriodEnd.setMonth(currentPeriodEnd.getMonth() + months);

    if (org.subscription) {
      await prisma.subscription.update({
        where: { organizationId: id },
        data: { status: "active", currentPeriodEnd, ...(planId !== undefined ? { planId } : {}) },
      });
    } else {
      const fallback = planId ?? (await prisma.plan.findFirst({ orderBy: { priceMonthlyUsd: "asc" } }))?.id;
      if (!fallback) return fail("No plans configured", 400);
      await prisma.subscription.create({
        data: { organizationId: id, planId: fallback, status: "active", currentPeriodEnd },
      });
    }

    const updated = await prisma.organization.update({
      where: { id },
      data: { status: "active" },
      select: {
        id: true, name: true, status: true,
        subscription: { select: { status: true, currentPeriodEnd: true, plan: { select: { code: true, name: true } } } },
      },
    });
    return ok({ success: true, organization: updated });
  }
);
