import { revalidatePath } from "next/cache";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { createHandler, fail, ok } from "@/lib/api/handler";
import { parsePlanFeatures, syncPlanFeaturesList } from "@/lib/planPricing";

export const GET = createHandler(
  { auth: "none", parseIdParam: "id", errorMessage: "Failed to fetch plan" },
  async ({ id }) => {
    const plan = await prisma.plan.findUnique({
      where: { id },
      include: { _count: { select: { subscriptions: true } } },
    });
    if (!plan) return fail("Plan not found", 404);
    return ok({ success: true, plan });
  }
);

export const PUT = createHandler(
  { auth: "superAdmin", parseIdParam: "id", errorMessage: "Failed to update plan" },
  async ({ req, id }) => {
    const { name, priceMonthlyUsd, maxUsers, maxShipmentsPerMonth, features } = await req.json();
    const existing = await prisma.plan.findUnique({ where: { id } });
    if (!existing) return fail("Plan not found", 404);

    const nextMaxUsers = maxUsers !== undefined ? parseInt(maxUsers, 10) : existing.maxUsers;
    const nextMaxShipments =
      maxShipmentsPerMonth !== undefined ? parseInt(maxShipmentsPerMonth, 10) : existing.maxShipmentsPerMonth;

    const mergedFeatures: Record<string, unknown> = {
      ...parsePlanFeatures(existing.features),
      ...(features || {}),
    };
    const maxBranchesRaw = Number(mergedFeatures.maxBranches);
    const trialDaysRaw = Number(mergedFeatures.trialDays);
    if (Array.isArray(mergedFeatures.featuresList)) {
      mergedFeatures.featuresList = syncPlanFeaturesList(mergedFeatures.featuresList, {
        maxShipmentsPerMonth: nextMaxShipments,
        maxUsers: nextMaxUsers,
        maxBranches: Number.isFinite(maxBranchesRaw) && maxBranchesRaw > 0 ? maxBranchesRaw : undefined,
        trialDays: Number.isFinite(trialDaysRaw) && trialDaysRaw > 0 ? trialDaysRaw : undefined,
      });
    }

    const plan = await prisma.plan.update({
      where: { id },
      data: {
        name: name !== undefined ? String(name).trim() : existing.name,
        priceMonthlyUsd: priceMonthlyUsd !== undefined ? parseFloat(priceMonthlyUsd) : existing.priceMonthlyUsd,
        maxUsers: nextMaxUsers,
        maxShipmentsPerMonth: nextMaxShipments,
        features: mergedFeatures as Prisma.InputJsonValue,
      },
    });
    revalidatePath("/");
    revalidatePath("/auth/signup");
    return ok({ success: true, plan });
  }
);

export const DELETE = createHandler(
  { auth: "superAdmin", parseIdParam: "id", errorMessage: "Failed to delete plan" },
  async ({ id }) => {
    const existing = await prisma.plan.findUnique({
      where: { id },
      include: { _count: { select: { subscriptions: true } } },
    });
    if (!existing) return fail("Plan not found", 404);

    if (existing._count.subscriptions > 0) {
      const features = { ...parsePlanFeatures(existing.features), isActive: false };
      const plan = await prisma.plan.update({
        where: { id },
        data: { features: features as Prisma.InputJsonValue },
      });
      revalidatePath("/");
      return ok({
        success: true,
        message: "Plan has active subscriptions. It was deactivated instead of deleted.",
        plan,
      });
    }

    await prisma.plan.delete({ where: { id } });
    revalidatePath("/");
    return ok({ success: true, message: "Plan deleted successfully" });
  }
);
