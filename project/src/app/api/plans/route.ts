import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { createHandler, fail, ok } from "@/lib/api/handler";
import {
  getCountryForTimezone, getLocalPricingContext, getLocalPricingContextForCurrency,
  parsePlanFeatures, resolveVisitorCountryAsync, syncPlanFeaturesList,
} from "@/lib/planPricing";

export const GET = createHandler(
  { auth: "none", errorMessage: "Failed to list plans" },
  async ({ req, searchParams }) => {
    const plans = await prisma.plan.findMany({ orderBy: { priceMonthlyUsd: "asc" }, include: { _count: { select: { subscriptions: true } } } });
    const currencyParam = searchParams.get("currency");
    const countryParam = searchParams.get("country");
    const tzParam = searchParams.get("tz");

    const ctx = currencyParam
      ? await getLocalPricingContextForCurrency(currencyParam)
      : countryParam
        ? await getLocalPricingContext(countryParam)
        : await (async () => {
            let country = await resolveVisitorCountryAsync(req.headers);
            if (country === "PK" && tzParam) country = getCountryForTimezone(tzParam) ?? country;
            return getLocalPricingContext(country);
          })();

    const convertedPlans = plans.map((plan) => {
      const f = { ...parsePlanFeatures(plan.features) };
      const discountPercent = f.yearlyDiscountPercent !== undefined ? parseFloat(String(f.yearlyDiscountPercent)) : 20;
      const localPriceMonthly = Number(plan.priceMonthlyUsd) * ctx.pkrToLocalRate;
      const localPriceAnnual = localPriceMonthly * 12 * (1 - discountPercent / 100);
      if (f.annualPrice !== undefined) f.annualPrice = parseFloat(String(f.annualPrice)) * ctx.pkrToLocalRate;

      const maxBranches = Number(f.maxBranches);
      const trialDays = Number(f.trialDays);
      const syncedList = Array.isArray(f.featuresList)
        ? syncPlanFeaturesList(f.featuresList, {
            maxShipmentsPerMonth: plan.maxShipmentsPerMonth, maxUsers: plan.maxUsers,
            maxBranches: Number.isFinite(maxBranches) && maxBranches > 0 ? maxBranches : undefined,
            trialDays: Number.isFinite(trialDays) && trialDays > 0 ? trialDays : undefined,
          })
        : f.featuresList;

      return {
        ...plan,
        priceMonthlyUsd: localPriceMonthly,
        features: { ...f, ...(syncedList !== undefined ? { featuresList: syncedList } : {}), currency: ctx.currency },
        localCurrency: ctx.currency, localPriceMonthly, localPriceAnnual, yearlyDiscountPercent: discountPercent,
      };
    });
    return ok({ success: true, plans: convertedPlans });
  }
);

export const POST = createHandler(
  { auth: "superAdmin", errorMessage: "Failed to create plan" },
  async ({ req }) => {
    const { code, name, priceMonthlyUsd, maxUsers, maxShipmentsPerMonth, features } = await req.json();
    if (!code?.trim() || !name?.trim() || priceMonthlyUsd === undefined || maxUsers === undefined || maxShipmentsPerMonth === undefined) {
      return fail("Missing required fields: code, name, priceMonthlyUsd, maxUsers, maxShipmentsPerMonth", 400);
    }
    const cleanCode = String(code).trim().toLowerCase();
    if (await prisma.plan.findUnique({ where: { code: cleanCode } })) return fail(`A plan with code "${cleanCode}" already exists.`, 409);

    const plan = await prisma.plan.create({
      data: { code: cleanCode, name: String(name).trim(), priceMonthlyUsd: parseFloat(priceMonthlyUsd), maxUsers: parseInt(maxUsers, 10), maxShipmentsPerMonth: parseInt(maxShipmentsPerMonth, 10), features: features || {} },
    });
    revalidatePath("/");
    return ok({ success: true, plan });
  }
);
