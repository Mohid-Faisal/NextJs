import { prisma } from "@/lib/prisma";
import { createHandler, ok } from "@/lib/api/handler";
import { isExpiringSoon, isTrialExpired, resolvePlanTrialDays } from "@/lib/planPricing";

export const dynamic = "force-dynamic";

export const GET = createHandler(
  { auth: "superAdmin", errorMessage: "Failed to load SaaS alerts" },
  async () => {
    const orgs = await prisma.organization.findMany({
      where: { NOT: { id: 1 } },
      select: {
        id: true, name: true, slug: true, status: true, createdAt: true,
        subscription: {
          select: {
            status: true, trialEndsAt: true, currentPeriodEnd: true,
            plan: { select: { code: true, name: true, features: true } },
          },
        },
      },
    });

    const nowMs = Date.now();
    let expiredTrialsCount = 0;
    let expiringSoonCount = 0;

    for (const org of orgs) {
      const normalized = {
        id: org.id, name: org.name, slug: org.slug, status: org.status, createdAt: org.createdAt,
        subscriptionStatus: org.subscription?.status ?? null,
        trialEndsAt: org.subscription?.trialEndsAt ?? null,
        currentPeriodEnd: org.subscription?.currentPeriodEnd ?? null,
        plan: org.subscription?.plan
          ? { code: org.subscription.plan.code, name: org.subscription.plan.name, trialDays: resolvePlanTrialDays(org.subscription.plan, 7) }
          : null,
      };
      if (isTrialExpired(normalized, nowMs)) expiredTrialsCount++;
      else if (isExpiringSoon(normalized, 7, nowMs)) expiringSoonCount++;
    }

    return ok({ success: true, expiredTrialsCount, expiringSoonCount });
  }
);
