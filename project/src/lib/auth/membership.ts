import { prisma } from "@/lib/prisma";
import { defaultAccounts } from "@/lib/accounts/defaultAccounts";
import { resolvePlanTrialDays } from "@/lib/saas/trialStatus";

function slugify(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48) || "org";
}

async function uniqueSlug(base: string): Promise<string> {
  const slug = slugify(base);
  let suffix = 0;

  while (true) {
    const candidate = suffix === 0 ? slug : `${slug}-${suffix}`;
    const taken = await prisma.organization.findUnique({ where: { slug: candidate } });
    if (!taken) return candidate;
    suffix++;
  }
}

export { slugify, uniqueSlug };

export type ResolvedMembership = {
  organizationId: number;
  orgRole: string;
  orgStatus: string;
  orgName: string;
  orgSlug: string;
};

/** Primary membership, or auto-link to pss-default for legacy users. */
export async function resolveMembership(userId: number): Promise<ResolvedMembership | null> {
  const membership = await prisma.organizationMember.findFirst({
    where: { userId },
    orderBy: { id: "asc" },
    include: {
      organization: {
        select: { id: true, name: true, slug: true, status: true },
      },
    },
  });

  if (membership) {
    return {
      organizationId: membership.organizationId,
      orgRole: membership.role,
      orgStatus: membership.organization.status,
      orgName: membership.organization.name,
      orgSlug: membership.organization.slug,
    };
  }

  const defaultOrg = await prisma.organization.findUnique({
    where: { slug: "pss-default" },
  });
  if (!defaultOrg) return null;

  const created = await prisma.organizationMember.create({
    data: {
      userId,
      organizationId: defaultOrg.id,
      role: "OWNER",
    },
    include: {
      organization: {
        select: { id: true, name: true, slug: true, status: true },
      },
    },
  });

  return {
    organizationId: created.organizationId,
    orgRole: created.role,
    orgStatus: created.organization.status,
    orgName: created.organization.name,
    orgSlug: created.organization.slug,
  };
}

export async function createOrganizationForSignup(
  companyName: string,
  userId: number,
  planCode = "trial",
  currency = "PKR"
): Promise<{ id: number; slug: string }> {
  const slug = await uniqueSlug(companyName);

  // Resolve the requested plan, falling back to trial or starter so a bad/empty code
  // never blocks signup.
  const plan =
    (await prisma.plan.findUnique({ where: { code: planCode } })) ??
    (await prisma.plan.findUnique({ where: { code: "trial" } })) ??
    (await prisma.plan.findUnique({ where: { code: "starter" } }));
  if (!plan) throw new Error("No subscription plans configured");

  const isTrialPlan = plan.code === "trial";
  const trialDays = resolvePlanTrialDays(plan, 7);
  const trialEndsAt = isTrialPlan ? new Date() : null;
  if (trialEndsAt) {
    trialEndsAt.setDate(trialEndsAt.getDate() + trialDays);
  }

  const org = await prisma.organization.create({
    data: {
      name: companyName.trim(),
      slug,
      status: isTrialPlan ? "trial" : "pending",
      currency,
      subscription: {
        create: {
          planId: plan.id,
          status: isTrialPlan ? "trialing" : "pending",
          trialEndsAt,
        },
      },
      members: {
        create: {
          userId,
          role: "OWNER",
        },
      },
    },
  });

  // Seed default Chart of Accounts for this organization so background calculations can occur immediately
  try {
    await prisma.chartOfAccount.createMany({
      data: defaultAccounts.map((account) => ({
        ...account,
        organizationId: org.id,
        isActive: true,
      })),
    });
  } catch (err) {
    console.error("Failed to seed default accounts during signup:", err);
  }

  return { id: org.id, slug: org.slug };
}
