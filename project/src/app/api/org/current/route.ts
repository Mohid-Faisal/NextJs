import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { createHandler, fail, ok } from "@/lib/api/handler";
import { validateLogoUrl } from "@/lib/logoUrl";
import { getTimezoneForCountry } from "@/lib/currency";

type RegionalSettings = { countryCode: string; timeZone: string; autoExchangeRates: boolean };
const CURRENCY_COUNTRY: Record<string, string> = { PKR: "PK", USD: "US", GBP: "GB", EUR: "DE", AED: "AE", SAR: "SA", INR: "IN", CAD: "CA", AUD: "AU", SGD: "SG", CNY: "CN", JPY: "JP" };
const regionalKey = (orgId: number) => `org${orgId}:settings_regional`;

const ORG_CACHE_TTL_MS = 60 * 1000;
type CachedOrgPayload = {
  expiresAt: number;
  organization: Record<string, unknown>;
  regional: RegionalSettings;
};
const orgCurrentCache = new Map<number, CachedOrgPayload>();

function resolveRegionalFromRow(rowValue: string | null | undefined, currency?: string | null): RegionalSettings {
  const countryCode = CURRENCY_COUNTRY[(currency || "PKR").toUpperCase()] || "US";
  const base: RegionalSettings = { countryCode, timeZone: getTimezoneForCountry(countryCode), autoExchangeRates: true };
  if (rowValue) { try { return { ...base, ...JSON.parse(rowValue) }; } catch { /* ignore */ } }
  return base;
}

async function loadRegional(orgId: number, currency?: string | null): Promise<RegionalSettings> {
  const row = await prisma.appSetting.findUnique({ where: { key: regionalKey(orgId) }, select: { value: true } });
  return resolveRegionalFromRow(row?.value, currency);
}

export const GET = createHandler(
  { auth: "session", errorMessage: "Failed to fetch organization" },
  async ({ session, orgId }) => {
    const cached = orgCurrentCache.get(orgId);
    if (cached && cached.expiresAt > Date.now()) {
      return NextResponse.json(
        { success: true, organization: cached.organization, regional: cached.regional, role: session.orgRole },
        { headers: { "Cache-Control": "private, max-age=30, stale-while-revalidate=60" } }
      );
    }

    const [org, regionalRow] = await Promise.all([
      prisma.organization.findUnique({
        where: { id: orgId },
        select: {
          id: true, name: true, slug: true, status: true, currency: true, logoUrl: true, website: true, createdAt: true,
          subscription: { select: { status: true, trialEndsAt: true, plan: { select: { code: true, name: true, maxUsers: true, maxShipmentsPerMonth: true, features: true } } } },
        },
      }),
      prisma.appSetting.findUnique({ where: { key: regionalKey(orgId) }, select: { value: true } }),
    ]);
    if (!org) return fail("Organization not found", 404);
    const regional = resolveRegionalFromRow(regionalRow?.value, org.currency);

    if (orgCurrentCache.size > 500) orgCurrentCache.clear();
    orgCurrentCache.set(orgId, { expiresAt: Date.now() + ORG_CACHE_TTL_MS, organization: org, regional });

    return NextResponse.json(
      { success: true, organization: org, regional, role: session.orgRole },
      { headers: { "Cache-Control": "private, max-age=30, stale-while-revalidate=60" } }
    );
  }
);

export const PATCH = createHandler(
  { roles: ["OWNER", "ADMIN"], errorMessage: "Failed to update organization" },
  async ({ req, session, orgId }) => {
    if (session.email === "demo@psswe.com") {
      return fail("Company branding settings are locked in Demo Mode. Start a Free Trial to customize your company details.", 403);
    }

    const body = await req.json();
    const data: { name?: string; logoUrl?: string | null; currency?: string; website?: string | null } = {};
    if (typeof body.name === "string") {
      if (!body.name.trim()) return fail("Name cannot be empty", 400);
      data.name = body.name.trim();
    }
    if (typeof body.currency === "string" && body.currency.trim()) data.currency = body.currency.trim().toUpperCase().slice(0, 8);
    if (body.logoUrl === null || typeof body.logoUrl === "string") {
      const logo = typeof body.logoUrl === "string" ? body.logoUrl.trim() : null;
      if (logo) { const check = validateLogoUrl(logo); if (!check.ok) return fail(check.reason, 400); }
      data.logoUrl = logo || null;
    }
    if (body.website === null || typeof body.website === "string") data.website = (typeof body.website === "string" ? body.website.trim() : null) || null;

    const hasRegional = typeof body.countryCode === "string" || typeof body.timeZone === "string" || typeof body.autoExchangeRates === "boolean";
    if (Object.keys(data).length === 0 && !hasRegional) return fail("No valid fields to update", 400);

    const select = { id: true, name: true, slug: true, status: true, currency: true, logoUrl: true, website: true };
    const updated = Object.keys(data).length > 0
      ? await prisma.organization.update({ where: { id: orgId }, data, select })
      : await prisma.organization.findUnique({ where: { id: orgId }, select });

    const regional = await loadRegional(orgId, updated?.currency);
    if (hasRegional) {
      if (typeof body.countryCode === "string" && body.countryCode.trim()) regional.countryCode = body.countryCode.trim().toUpperCase().slice(0, 4);
      if (typeof body.timeZone === "string" && body.timeZone.trim()) regional.timeZone = body.timeZone.trim().slice(0, 80);
      if (typeof body.autoExchangeRates === "boolean") regional.autoExchangeRates = body.autoExchangeRates;
      await prisma.appSetting.upsert({ where: { key: regionalKey(orgId) }, update: { value: JSON.stringify(regional) }, create: { key: regionalKey(orgId), value: JSON.stringify(regional) } });
    }
    orgCurrentCache.delete(orgId);
    return ok({ success: true, organization: updated, regional });
  }
);
