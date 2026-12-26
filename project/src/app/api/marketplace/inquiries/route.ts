import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { audit } from "@/lib/audit";
import { fail, ok, withMarketplaceAuth } from "@/lib/api/handler";
import {
  generateAccessToken,
  generateReferenceCode,
  generateVerificationCode,
  generateVerificationToken,
  invalidateMarketplaceCache,
  MKT_CURRENCY_ENUM,
  MKT_INCOTERM_ENUM,
  MKT_SERVICE_MODE_ENUM,
  mktAttachmentArray,
  optionalNonNegNumber,
  optionalPositiveNumber,
  parseMarketplaceBody,
  RFQ_COOKIE_NAME,
  sendMarketplaceVerificationEmail,
  setMarketplaceCookie,
  snapshotForContext,
} from "@/lib/marketplace/store";
import { matchProvidersForInquiry } from "@/lib/marketplace/matching";
import { notifyMatchedProvidersForInquiry } from "@/lib/marketplace/notifications";

const optStr = (max: number) => z.string().trim().max(max).optional().default("");
const createInquirySchema = z.object({
  customerType: z.enum(["B2B", "B2C"]).default("B2B"),
  customerSegment: z.enum(["B2B_EXPORTER", "B2B_IMPORTER", "ECOMMERCE", "B2B_ENTERPRISE", "INDIVIDUAL_B2C"]).optional().default("B2B_ENTERPRISE"),
  customerName: z.string().trim().min(2, "Contact name is required.").max(80),
  companyName: optStr(100),
  customerEmail: z.string().trim().email("Valid email address is required.").max(120),
  customerPhone: optStr(40),
  serviceMode: MKT_SERVICE_MODE_ENUM,
  cargoType: z.string().trim().min(2, "Cargo type is required.").max(80),
  originCountry: z.string().trim().min(2, "Origin country is required.").max(60),
  originCity: z.string().trim().min(2, "Origin city is required.").max(60),
  originPostalCode: optStr(24),
  destinationCountry: z.string().trim().min(2, "Destination country is required.").max(60),
  destinationCity: z.string().trim().min(2, "Destination city is required.").max(60),
  destinationPostalCode: optStr(24),
  pickupRequired: z.boolean().optional().default(true),
  deliveryRequired: z.boolean().optional().default(true),
  weightKg: z.coerce.number().positive("Weight must be greater than 0.").max(500000),
  lengthCm: optionalNonNegNumber(5000),
  widthCm: optionalNonNegNumber(5000),
  heightCm: optionalNonNegNumber(5000),
  volumeCbm: optionalNonNegNumber(10000),
  pieces: z.coerce.number().int().min(1).max(100000).default(1),
  incoterm: MKT_INCOTERM_ENUM.default("DDP"),
  targetDate: optStr(30),
  preferredDeliveryTime: optStr(60),
  expiresAt: optStr(30),
  visibility: z.enum(["PUBLIC", "PRIVATE", "INVITE_ONLY"]).optional().default("PUBLIC"),
  invitedVendorIds: z.array(z.coerce.number().int().positive()).max(20).optional().default([]),
  insuranceRequired: z.boolean().optional().default(false),
  customsRequired: z.boolean().optional().default(false),
  specialHandling: optStr(400),
  attachments: mktAttachmentArray(5 * 1024 * 1024),
  saveAsDraft: z.boolean().optional().default(false),
  budgetMax: optionalPositiveNumber(10000000),
  currency: MKT_CURRENCY_ENUM.default("USD"),
  notes: z.string().trim().min(10, "Please describe your shipment requirements (at least 10 characters).").max(1200),
});

export const POST = withMarketplaceAuth(
  {
    loadVendor: false,
    rateLimit: { key: "mkt-inquiry", requests: 10, windowMs: 3_600_000 },
    errorMessage: "Failed to publish shipping inquiry. Please try again.",
  },
  async (ctx) => {
    const parsed = await parseMarketplaceBody(ctx.req, createInquirySchema, "Invalid inquiry data.");
    if (parsed.error) return parsed.error;

    const { saveAsDraft, invitedVendorIds, ...input } = parsed.data;
    const isRegisteredSaasUser = Boolean(ctx.session?.userId);
    const accessToken = generateAccessToken();
    const verificationCode = isRegisteredSaasUser ? null : generateVerificationCode();
    const verificationToken = isRegisteredSaasUser ? null : generateVerificationToken();
    const verificationExpires = isRegisteredSaasUser ? null : new Date(Date.now() + 30 * 60 * 1000);

    const hasDims = Boolean(input.lengthCm && input.widthCm && input.heightCm);
    const dimVolWeight = hasDims ? Number((((input.lengthCm! * input.widthCm! * input.heightCm!) / 5000) * input.pieces).toFixed(2)) : null;
    const chargeableWeightKg = dimVolWeight !== null ? Math.max(input.weightKg, dimVolWeight) : input.weightKg;
    const volumeCbm = input.volumeCbm ?? (hasDims ? Number((((input.lengthCm! * input.widthCm! * input.heightCm!) / 1_000_000) * input.pieces).toFixed(4)) : null);

    const invitedVendors = invitedVendorIds.length
      ? await prisma.marketplaceVendor.findMany({
          where: { id: { in: invitedVendorIds }, isActive: true, emailVerified: true },
          select: { contactEmail: true },
        })
      : [];
    const invitedVendorEmails = invitedVendors.map((v) => v.contactEmail.trim().toLowerCase());

    const baseData = {
      ...input,
      customerSegment: input.customerSegment || (input.customerType === "B2C" ? "INDIVIDUAL_B2C" : "B2B_ENTERPRISE"),
      companyName: input.companyName || null,
      customerPhone: input.customerPhone || null,
      originPostalCode: input.originPostalCode || null,
      destinationPostalCode: input.destinationPostalCode || null,
      targetDate: input.targetDate || null,
      preferredDeliveryTime: input.preferredDeliveryTime || null,
      expiresAt: input.expiresAt || null,
      specialHandling: input.specialHandling || null,
      lengthCm: input.lengthCm ?? null,
      widthCm: input.widthCm ?? null,
      heightCm: input.heightCm ?? null,
      budgetMax: input.budgetMax ?? null,
      customerUserId: ctx.session?.userId ?? null,
      accessToken,
      chargeableWeightKg,
      volumeCbm,
      invitedVendorEmails: invitedVendorEmails.length > 0 ? invitedVendorEmails : undefined,
      attachments: input.attachments.length > 0 ? input.attachments : undefined,
      status: saveAsDraft ? "DRAFT" : isRegisteredSaasUser ? "OPEN" : "PENDING_VERIFICATION",
      emailVerified: isRegisteredSaasUser || saveAsDraft,
      emailVerificationCode: saveAsDraft ? null : verificationCode,
      emailVerificationToken: saveAsDraft ? null : verificationToken,
      emailVerificationExpires: saveAsDraft ? null : verificationExpires,
    };

    let createdInquiry = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        createdInquiry = await prisma.marketplaceInquiry.create({
          data: { referenceCode: generateReferenceCode(), ...baseData },
        });
        break;
      } catch {
        if (attempt === 2) throw new Error("Failed to allocate unique RFQ code.");
      }
    }
    if (!createdInquiry) return fail("Unable to create shipping inquiry.", 500);

    if (!isRegisteredSaasUser && verificationCode && verificationToken) {
      try {
        await sendMarketplaceVerificationEmail({
          to: input.customerEmail,
          target: "inquiry",
          label: `${createdInquiry.referenceCode} (${input.originCity} -> ${input.destinationCity})`,
          code: verificationCode,
          token: verificationToken,
        });
      } catch (emailError) {
        console.error("Inquiry verification email failed:", emailError);
        await prisma.marketplaceInquiry.delete({ where: { id: createdInquiry.id } }).catch(() => null);
        return fail("We could not send the verification email to that address. Please check your email and try again.", 502);
      }
      return ok({
        success: true, requiresVerification: true, verificationTarget: "inquiry",
        id: createdInquiry.id, referenceCode: createdInquiry.referenceCode, email: input.customerEmail,
      }, 202);
    }

    invalidateMarketplaceCache();
    const ownedTokens = { ...ctx.ownedRfqTokens, [createdInquiry.id]: accessToken };
    const snapshot = await snapshotForContext(ctx, { ownedTokens });

    if (createdInquiry.status === "OPEN") {
      const matched = matchProvidersForInquiry(createdInquiry, snapshot.vendors, invitedVendorEmails).slice(0, 5);
      await Promise.all([
        audit(
          ctx.session?.userId ? { userId: ctx.session.userId, email: ctx.session.email, organizationId: ctx.session.organizationId ?? null } : null,
          ctx.req, "marketplace.inquiry.created", "MarketplaceInquiry", createdInquiry.id,
          { referenceCode: createdInquiry.referenceCode, matchedProviders: matched.map((m) => ({ id: m.vendor.id, score: m.score })) }
        ),
        notifyMatchedProvidersForInquiry(createdInquiry, snapshot.vendors, invitedVendorEmails),
      ]);
    }

    return setMarketplaceCookie(
      ok({ success: true, requiresVerification: false, inquiryId: createdInquiry.id, referenceCode: createdInquiry.referenceCode, snapshot }),
      RFQ_COOKIE_NAME,
      JSON.stringify(ownedTokens)
    );
  }
);
