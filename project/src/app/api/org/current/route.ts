import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireApiSession } from "@/lib/auth/requireApiSession";
import { validateLogoUrl } from "@/lib/logoUrl";
import { getTimezoneForCountry } from "@/lib/currency";

const MANAGE_ROLES = ["OWNER", "ADMIN"];

type RegionalSettings = {
  countryCode: string;
  timeZone: string;
  autoExchangeRates: boolean;
};

function regionalSettingKey(orgId: number): string {
  return `org${orgId}:settings_regional`;
}

function defaultRegionalForCurrency(currency?: string | null): RegionalSettings {
  const c = (currency || "PKR").toUpperCase();
  const countryByCurrency: Record<string, string> = {
    PKR: "PK",
    USD: "US",
    GBP: "GB",
    EUR: "DE",
    AED: "AE",
    SAR: "SA",
    INR: "IN",
    CAD: "CA",
    AUD: "AU",
    SGD: "SG",
    CNY: "CN",
    JPY: "JP",
  };
  const countryCode = countryByCurrency[c] || "US";
  return {
    countryCode,
    timeZone: getTimezoneForCountry(countryCode),
    autoExchangeRates: true,
  };
}

/** GET /api/org/current — current org details for any member. */
export async function GET(req: NextRequest) {
  const auth = await requireApiSession(req);
  if (auth.error) return auth.error;
  const session = auth.session;

  try {
    const org = await prisma.organization.findUnique({
      where: { id: session.organizationId },
      select: {
        id: true,
        name: true,
        slug: true,
        status: true,
        currency: true,
        logoUrl: true,
        website: true,
        createdAt: true,
        subscription: {
          select: {
            status: true,
            trialEndsAt: true,
            plan: { select: { code: true, name: true, maxUsers: true, maxShipmentsPerMonth: true, features: true } },
          },
        },
      },
    });
    if (!org) {
      return NextResponse.json({ success: false, error: "Organization not found" }, { status: 404 });
    }

    const regionalRow = await prisma.appSetting.findUnique({
      where: { key: regionalSettingKey(session.organizationId) },
    });
    let regional = defaultRegionalForCurrency(org.currency);
    if (regionalRow?.value) {
      try {
        regional = { ...regional, ...JSON.parse(regionalRow.value) };
      } catch {
        // ignore malformed JSON and keep default
      }
    }

    return NextResponse.json(
      { success: true, organization: org, regional, role: session.orgRole },
      {
        headers: {
          "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
        },
      }
    );
  } catch (error) {
    console.error("Error fetching organization:", error);
    return NextResponse.json({ success: false, error: "Failed to fetch organization" }, { status: 500 });
  }
}

/** PATCH /api/org/current — update name, logo, currency, website. OWNER/ADMIN only. */
export async function PATCH(req: NextRequest) {
  const auth = await requireApiSession(req);
  if (auth.error) return auth.error;
  const session = auth.session;

  if (!MANAGE_ROLES.includes(session.orgRole)) {
    return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 });
  }

  if (session.email === "demo@psswe.com") {
    return NextResponse.json(
      { success: false, error: "Company branding settings are locked in Demo Mode. Start a Free Trial to customize your company details." },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const data: { name?: string; logoUrl?: string | null; currency?: string; website?: string | null } = {};

    if (typeof body.name === "string") {
      const trimmed = body.name.trim();
      if (!trimmed) {
        return NextResponse.json({ success: false, error: "Name cannot be empty" }, { status: 400 });
      }
      data.name = trimmed;
    }
    if (typeof body.currency === "string" && body.currency.trim()) {
      data.currency = body.currency.trim().toUpperCase().slice(0, 8);
    }
    if (body.logoUrl === null || typeof body.logoUrl === "string") {
      const logo = typeof body.logoUrl === "string" ? body.logoUrl.trim() : null;
      if (logo) {
        // SECURITY: logoUrl is consumed by server-side fetch/path-join sinks;
        // reject values that could be used for SSRF or path traversal.
        const check = validateLogoUrl(logo);
        if (!check.ok) {
          return NextResponse.json(
            { success: false, error: check.reason },
            { status: 400 }
          );
        }
      }
      data.logoUrl = logo || null;
    }
    if (body.website === null || typeof body.website === "string") {
      const web = typeof body.website === "string" ? body.website.trim() : null;
      data.website = web || null;
    }

    const hasRegionalUpdate =
      typeof body.countryCode === "string" ||
      typeof body.timeZone === "string" ||
      typeof body.autoExchangeRates === "boolean";

    if (Object.keys(data).length === 0 && !hasRegionalUpdate) {
      return NextResponse.json({ success: false, error: "No valid fields to update" }, { status: 400 });
    }

    const updated =
      Object.keys(data).length > 0
        ? await prisma.organization.update({
            where: { id: session.organizationId },
            data,
            select: { id: true, name: true, slug: true, status: true, currency: true, logoUrl: true, website: true },
          })
        : await prisma.organization.findUnique({
            where: { id: session.organizationId },
            select: { id: true, name: true, slug: true, status: true, currency: true, logoUrl: true, website: true },
          });

    let regional = defaultRegionalForCurrency(updated?.currency);
    const existingRegional = await prisma.appSetting.findUnique({
      where: { key: regionalSettingKey(session.organizationId) },
    });
    if (existingRegional?.value) {
      try {
        regional = { ...regional, ...JSON.parse(existingRegional.value) };
      } catch {
        // ignore
      }
    }

    if (hasRegionalUpdate) {
      if (typeof body.countryCode === "string" && body.countryCode.trim()) {
        regional.countryCode = body.countryCode.trim().toUpperCase().slice(0, 4);
      }
      if (typeof body.timeZone === "string" && body.timeZone.trim()) {
        regional.timeZone = body.timeZone.trim().slice(0, 80);
      }
      if (typeof body.autoExchangeRates === "boolean") {
        regional.autoExchangeRates = body.autoExchangeRates;
      }

      await prisma.appSetting.upsert({
        where: { key: regionalSettingKey(session.organizationId) },
        update: { value: JSON.stringify(regional) },
        create: { key: regionalSettingKey(session.organizationId), value: JSON.stringify(regional) },
      });
    }

    return NextResponse.json({ success: true, organization: updated, regional });
  } catch (error) {
    console.error("Error patching organization:", error);
    return NextResponse.json({ success: false, error: "Failed to update organization" }, { status: 500 });
  }
}
