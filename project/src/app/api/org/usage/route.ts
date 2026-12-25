import { prisma } from "@/lib/prisma";
import { createHandler, ok } from "@/lib/api/handler";
import { DEFAULT_ORG_ID, getOrgPlan, getOrgUsage, resolveMaxBranches } from "@/lib/billing/usage";

export const GET = createHandler(
  { auth: "session", errorMessage: "Failed to fetch usage" },
  async ({ session, orgId }) => {
    const [plan, usage, officesCount, agenciesCount] = await Promise.all([
      getOrgPlan(orgId),
      getOrgUsage(orgId),
      prisma.office.count({ where: { organizationId: orgId } }),
      prisma.agency.count({ where: { organizationId: orgId } }),
    ]);

    const unlimited =
      orgId === DEFAULT_ORG_ID || !plan || plan.features.unlimited === true || plan.maxShipmentsPerMonth <= 0;
    const maxBranches = plan && orgId !== DEFAULT_ORG_ID ? resolveMaxBranches(plan) : -1;

    return ok({
      success: true,
      usage: {
        shipmentsThisMonth: usage.shipmentsThisMonth,
        maxShipmentsPerMonth: unlimited ? -1 : plan!.maxShipmentsPerMonth,
        members: usage.members,
        maxUsers: !plan || plan.maxUsers <= 0 ? -1 : plan.maxUsers,
        branches: officesCount + agenciesCount,
        maxBranches,
      },
      plan: plan
        ? {
            code: plan.code, name: plan.name, maxShipmentsPerMonth: plan.maxShipmentsPerMonth,
            maxUsers: plan.maxUsers, features: plan.features,
            subscriptionStatus: plan.subscriptionStatus, trialEndsAt: plan.trialEndsAt,
          }
        : null,
      role: session.orgRole,
    });
  }
);
