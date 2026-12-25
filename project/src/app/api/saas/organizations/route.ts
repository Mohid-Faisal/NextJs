import { prisma } from "@/lib/prisma";
import { createHandler, ok } from "@/lib/api/handler";
import { isDemoOrg, isTrialExpired, resolvePlanTrialDays } from "@/lib/planPricing";

export const GET = createHandler(
  { auth: "superAdmin", errorMessage: "Failed to list organizations" },
  async () => {
    const [organizations, shipmentCounts, allPaymentProofs, platformOrg] = await Promise.all([
      prisma.organization.findMany({
        where: { NOT: { id: 1 } }, orderBy: { createdAt: "asc" },
        select: {
          id: true, name: true, slug: true, status: true, currency: true, createdAt: true,
          _count: { select: { members: true } },
          members: { orderBy: { id: "asc" }, select: { role: true, user: { select: { email: true, name: true } } } },
          subscription: { select: { status: true, currentPeriodEnd: true, trialEndsAt: true, plan: { select: { code: true, name: true, priceMonthlyUsd: true, features: true } } } },
          paymentProofs: { select: { amount: true, status: true, createdAt: true } },
        },
      }),
      prisma.shipment.groupBy({ by: ["organizationId"], _count: { _all: true } }),
      prisma.paymentProof.findMany({ include: { organization: { select: { name: true } }, plan: { select: { name: true } } }, orderBy: { createdAt: "desc" } }),
      prisma.organization.findUnique({ where: { id: 1 }, select: { currency: true } }),
    ]);

    const shipMap = new Map(shipmentCounts.map((r) => [r.organizationId, r._count._all]));
    const data = organizations.map((org) => {
      const owner = org.members.find((m) => m.role?.toUpperCase() === "OWNER") ?? org.members.find((m) => m.role?.toUpperCase() === "ADMIN") ?? org.members[0];
      const memberEmails = Array.from(new Set(org.members.map((m) => m.user?.email).filter((e): e is string => Boolean(e))));
      return {
        id: org.id, name: org.name, slug: org.slug, status: org.status, currency: org.currency, createdAt: org.createdAt,
        memberCount: org._count.members, ownerEmail: owner?.user?.email ?? memberEmails[0] ?? null, memberEmails,
        shipmentCount: shipMap.get(org.id) ?? 0,
        plan: org.subscription?.plan
          ? { code: org.subscription.plan.code, name: org.subscription.plan.name, priceMonthlyUsd: org.subscription.plan.priceMonthlyUsd, trialDays: resolvePlanTrialDays(org.subscription.plan, 7) }
          : null,
        subscriptionStatus: org.subscription?.status ?? null, currentPeriodEnd: org.subscription?.currentPeriodEnd ?? null,
        trialEndsAt: org.subscription?.trialEndsAt ?? null, paymentProofs: org.paymentProofs || [],
      };
    });

    const now = new Date();
    const months = Array.from({ length: 12 }, (_, idx) => {
      const d = new Date(now.getFullYear(), now.getMonth() - (11 - idx), 1);
      return { label: d.toLocaleDateString("en-US", { month: "short", year: "numeric" }), start: d.getTime(), end: new Date(d.getFullYear(), d.getMonth() + 1, 0, 23, 59, 59, 999).getTime(), revenue: 0 };
    });
    const approved = allPaymentProofs.filter((p) => p.status === "approved");
    for (const p of approved) {
      const b = months.find((m) => p.createdAt.getTime() >= m.start && p.createdAt.getTime() <= m.end);
      if (b) b.revenue += p.amount;
    }

    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const startOfYear = new Date(now.getFullYear(), 0, 1);
    const nowMs = now.getTime();
    const nonDemo = data.filter((org) => !isDemoOrg(org));

    return ok({
      success: true, organizations: data, paymentProofs: allPaymentProofs,
      stats: {
        currency: platformOrg?.currency || "PKR",
        revenueThisMonth: approved.filter((p) => p.createdAt >= startOfMonth).reduce((s, p) => s + p.amount, 0),
        revenueThisYear: approved.filter((p) => p.createdAt >= startOfYear).reduce((s, p) => s + p.amount, 0),
        activeSubsCount: nonDemo.filter((o) => !isTrialExpired(o, nowMs) && (o.status === "active" || o.status === "trial")).length,
        gracePeriodCount: nonDemo.filter((o) => ["grace", "past_due", "grace_period"].includes(o.subscriptionStatus?.toLowerCase() ?? "")).length,
        readOnlyCount: nonDemo.filter((o) => o.status === "suspended").length,
        noSubCount: nonDemo.filter((o) => !o.plan).length,
        expiredTrialsCount: data.filter((o) => isTrialExpired(o, nowMs)).length,
        chartData: months.map((m) => ({ name: m.label, revenue: m.revenue })),
        transactions: approved.slice(0, 5).map((p) => ({ id: p.id, organizationName: p.organization.name, planName: p.plan.name, amount: p.amount, createdAt: p.createdAt.toISOString() })),
      },
    });
  }
);
