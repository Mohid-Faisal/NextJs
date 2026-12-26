import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { fail, ok, withMarketplaceAuth } from "@/lib/api/handler";
import {
  generateVerificationCode,
  generateVerificationToken,
  invalidateMarketplaceCache,
  MKT_PROVIDER_TYPE_ENUM,
  MKT_SERVICE_MODE_ENUM,
  parseMarketplaceBody,
  queryPaginatedVendors,
  sendMarketplaceVerificationEmail,
  setMarketplaceCookie,
  snapshotForContext,
  VENDOR_COOKIE_NAME,
} from "@/lib/marketplace/store";

export const GET = withMarketplaceAuth(
  { skipBootstrap: true, loadVendor: false, errorMessage: "Unable to load global providers." },
  async ({ searchParams: sp }) =>
    NextResponse.json(
      await queryPaginatedVendors({
        page: Number(sp.get("page") || "1"), pageSize: Number(sp.get("pageSize") || "12"),
        q: sp.get("q") || "", providerType: sp.get("providerType") || "ALL",
        region: sp.get("region") || "ALL", country: sp.get("country") || "ALL",
      }),
      { headers: { "Cache-Control": "public, max-age=30, s-maxage=30, stale-while-revalidate=60" } }
    )
);

const optStr = (max: number, def = "") => z.string().trim().max(max).optional().default(def);
const registerVendorSchema = z.object({
  companyName: z.string().trim().min(2, "Company name is required.").max(100),
  providerType: MKT_PROVIDER_TYPE_ENUM,
  country: z.string().trim().min(2, "Country is required.").max(60),
  countryCode: optStr(4),
  city: z.string().trim().min(2, "City is required.").max(60),
  serviceModes: z.array(MKT_SERVICE_MODE_ENUM).min(1, "Select at least one shipping service mode."),
  regionsServed: z.array(z.string().trim().min(2).max(50)).min(1, "Select at least one operating region."),
  operatingCountries: z.array(z.string().trim().min(2).max(60)).optional().default([]),
  headquarters: optStr(120),
  logoUrl: optStr(500),
  registrationNumber: optStr(80),
  yearsInOperation: z.coerce.number().int().min(1).max(200).optional().default(5),
  serviceAvailability: optStr(80, "24/7 Global Desk"),
  priceRangeTier: z.enum(["ECONOMY", "MID_MARKET", "PREMIUM"]).optional().default("MID_MARKET"),
  typicalDeliveryDays: optStr(60, "2-5 Days"),
  contactEmail: z.string().trim().email("Valid business email is required.").max(120),
  contactPhone: optStr(40),
  website: optStr(160),
  description: z.string().trim().min(15, "Provide a brief summary of your logistics capabilities (15+ chars).").max(800),
});

export const POST = withMarketplaceAuth(
  {
    loadVendor: false,
    rateLimit: { key: "mkt-vendor", requests: 15, windowMs: 3_600_000 },
    errorMessage: "Unable to register logistics provider right now.",
  },
  async (ctx) => {
    const parsed = await parseMarketplaceBody(ctx.req, registerVendorSchema, "Invalid provider profile.");
    if (parsed.error) return parsed.error;

    const input = parsed.data;
    const isSaas = Boolean(ctx.session?.userId);
    const website = input.website ? (/^https?:\/\//i.test(input.website) ? input.website : `https://${input.website}`) : null;

    let vendor =
      (ctx.session?.organizationId ? await prisma.marketplaceVendor.findFirst({ where: { organizationId: ctx.session.organizationId } }) : null) ??
      (ctx.vendorCookieId ? await prisma.marketplaceVendor.findUnique({ where: { id: ctx.vendorCookieId } }) : null);

    if (!vendor) {
      const byEmail = await prisma.marketplaceVendor.findFirst({ where: { contactEmail: input.contactEmail } });
      if (byEmail) {
        if (!isSaas && byEmail.emailVerified && byEmail.isActive && byEmail.verified) {
          return fail("A verified provider profile with this email already exists. Sign in with your PSS SaaS account to manage it, or use a different business email.", 409);
        }
        vendor = byEmail;
      }
    }

    const emailChanged = Boolean(vendor && vendor.contactEmail.toLowerCase() !== input.contactEmail.toLowerCase());
    const needsVerify = !isSaas && (!vendor || !vendor.emailVerified || !vendor.verified || emailChanged);
    const code = needsVerify ? generateVerificationCode() : null;
    const token = needsVerify ? generateVerificationToken() : null;
    const expires = needsVerify ? new Date(Date.now() + 30 * 60 * 1000) : null;
    const createdFreshPending = !vendor && !isSaas;

    const profileData = {
      ...input,
      countryCode: input.countryCode.toUpperCase(),
      contactPhone: input.contactPhone || null,
      website,
      logoUrl: input.logoUrl || null,
      headquarters: input.headquarters || `${input.city}, ${input.country}`,
      operatingCountries: input.operatingCountries.length > 0 ? input.operatingCountries : [input.country],
      registrationNumber: input.registrationNumber || null,
      emailVerificationCode: code,
      emailVerificationToken: token,
      emailVerificationExpires: expires,
    };

    vendor = vendor
      ? await prisma.marketplaceVendor.update({
          where: { id: vendor.id },
          data: {
            ...profileData,
            verified: isSaas ? true : emailChanged ? false : vendor.verified,
            emailVerified: isSaas ? true : emailChanged ? false : vendor.emailVerified,
            isActive: isSaas ? true : vendor.isActive && !emailChanged,
          },
        })
      : await prisma.marketplaceVendor.create({
          data: {
            ...profileData,
            organizationId: ctx.session?.organizationId ?? null,
            userId: ctx.session?.userId ?? null,
            verified: isSaas, emailVerified: isSaas, isActive: isSaas, rating: 4.8, completedShipments: 0,
          },
        });

    if (needsVerify && code && token) {
      try {
        await sendMarketplaceVerificationEmail({ to: input.contactEmail, target: "vendor", label: input.companyName, code, token });
      } catch (emailError) {
        console.error("Vendor verification email failed:", emailError);
        if (createdFreshPending) await prisma.marketplaceVendor.delete({ where: { id: vendor.id } }).catch(() => null);
        return fail("We could not send the verification email to that address. Please check the email and try again.", 502);
      }
      return ok({ success: true, requiresVerification: true, verificationTarget: "vendor", id: vendor.id, companyName: vendor.companyName, email: input.contactEmail }, 202);
    }

    invalidateMarketplaceCache();
    const snapshot = await snapshotForContext(ctx, { vendorCookieId: vendor.id });
    return setMarketplaceCookie(
      ok({ success: true, requiresVerification: false, vendorId: vendor.id, snapshot }),
      VENDOR_COOKIE_NAME,
      String(vendor.id)
    );
  }
);
