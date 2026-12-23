import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireSuperAdmin } from "@/lib/auth/requireSuperAdmin";
import { isTrialExpired, isExpiringSoon } from "@/lib/saas/trialStatus";

export const dynamic = "force-dynamic";

/**
 * GET /api/saas/alerts
 * Super-admin only. Lightweight endpoint returning counts of expired trials
 * and subscriptions/trials expiring within 7 days for sidebar/header badges.
 */
export async function GET(req: NextRequest) {
  const auth = await requireSuperAdmin(req);
  if (auth.error) return auth.error;

  try {
    const orgs = await prisma.organization.findMany({
      where: { NOT: { id: 1 } },
      select: {
        id: true,
        name: true,
        slug: true,
        status: true,
        subscription: {
          select: {
            status: true,
            trialEndsAt: true,
            currentPeriodEnd: true,
            plan: { select: { code: true, name: true } },
          },
        },
      },
    });

    const nowMs = Date.now();
    let expiredTrialsCount = 0;
    let expiringSoonCount = 0;

    for (const org of orgs) {
      const normalized = {
        id: org.id,
        name: org.name,
        slug: org.slug,
        status: org.status,
        subscriptionStatus: org.subscription?.status ?? null,
        trialEndsAt: org.subscription?.trialEndsAt ?? null,
        currentPeriodEnd: org.subscription?.currentPeriodEnd ?? null,
        plan: org.subscription?.plan ?? null,
      };
      if (isTrialExpired(normalized, nowMs)) {
        expiredTrialsCount++;
      } else if (isExpiringSoon(normalized, 7, nowMs)) {
        expiringSoonCount++;
      }
    }

    return NextResponse.json({
      success: true,
      expiredTrialsCount,
      expiringSoonCount,
    });
  } catch (error) {
    console.error("Error loading SaaS alerts:", error);
    return NextResponse.json(
      { success: false, error: "Failed to load SaaS alerts" },
      { status: 500 }
    );
  }
}
