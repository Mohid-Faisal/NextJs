import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getClientIp, rateLimit, rateLimitResponse } from "@/lib/rateLimit";
import { fail, ok, withMarketplaceAuth } from "@/lib/api/handler";
import {
  generateVerificationCode,
  generateVerificationToken,
  invalidateMarketplaceCache,
  parseMarketplaceBody,
  RFQ_COOKIE_NAME,
  sendMarketplaceVerificationEmail,
  setMarketplaceCookie,
  snapshotForContext,
  VENDOR_COOKIE_NAME,
} from "@/lib/marketplace/store";
import { notifyMatchedProvidersForInquiry } from "@/lib/marketplace/notifications";

const verifySchema = z.object({
  action: z.enum(["verify", "resend"]).default("verify"),
  type: z.enum(["inquiry", "vendor"]),
  id: z.coerce.number().int().positive().optional(),
  email: z.string().trim().email().optional(),
  code: z.string().trim().max(12).optional(),
  token: z.string().trim().max(120).optional(),
});

const CLEAR_TOKENS = { emailVerificationCode: null, emailVerificationToken: null, emailVerificationExpires: null };

export const POST = withMarketplaceAuth(
  {
    loadVendor: false,
    rateLimit: { key: "mkt-verify", requests: 25, windowMs: 3_600_000 },
    errorMessage: "Verification failed. Please try again.",
  },
  async (ctx) => {
    const parsed = await parseMarketplaceBody(ctx.req, verifySchema, "Invalid verification request.");
    if (parsed.error) return parsed.error;

    const input = parsed.data;
    const isInquiry = input.type === "inquiry";

    if (input.action === "resend") {
      const resendLimit = rateLimit(`mkt-resend:${getClientIp(ctx.req)}:${input.type}`, 5, 3_600_000);
      if (!resendLimit.allowed) return rateLimitResponse(resendLimit);
      if (!input.id || !input.email) return fail("Record ID and email are required to resend verification.", 400);

      const tokenFields = {
        emailVerificationCode: generateVerificationCode(),
        emailVerificationToken: generateVerificationToken(),
        emailVerificationExpires: new Date(Date.now() + 30 * 60 * 1000),
      };

      if (isInquiry) {
        const inq = await prisma.marketplaceInquiry.findFirst({ where: { id: input.id, customerEmail: input.email } });
        if (!inq) return fail("Pending inquiry not found.", 404);
        if (inq.emailVerified) return ok({ success: true, alreadyVerified: true, target: "inquiry", referenceCode: inq.referenceCode });
        await prisma.marketplaceInquiry.update({ where: { id: inq.id }, data: tokenFields });
        await sendMarketplaceVerificationEmail({
          to: inq.customerEmail, target: "inquiry", label: `${inq.referenceCode} (${inq.originCity} -> ${inq.destinationCity})`,
          code: tokenFields.emailVerificationCode, token: tokenFields.emailVerificationToken,
        });
      } else {
        const v = await prisma.marketplaceVendor.findFirst({ where: { id: input.id, contactEmail: input.email } });
        if (!v) return fail("Pending provider profile not found.", 404);
        if (v.emailVerified && v.isActive && v.verified) return ok({ success: true, alreadyVerified: true, target: "vendor", companyName: v.companyName });
        await prisma.marketplaceVendor.update({ where: { id: v.id }, data: tokenFields });
        await sendMarketplaceVerificationEmail({
          to: v.contactEmail, target: "vendor", label: v.companyName,
          code: tokenFields.emailVerificationCode, token: tokenFields.emailVerificationToken,
        });
      }
      return ok({ success: true, resent: true, message: "A fresh 6-digit verification code has been sent to your email." });
    }

    if (!input.token && !input.code) return fail("Enter the 6-digit verification code sent to your email.", 400);

    const now = new Date();
    const ownedTokens = { ...ctx.ownedRfqTokens };
    let vendorCookieId = ctx.vendorCookieId;
    let verifiedInquiryId: number | null = null;
    let verifiedReferenceCode: string | null = null;
    let verifiedVendorId: number | null = null;
    let verifiedCompanyName: string | null = null;

    if (isInquiry) {
      const inq = await prisma.marketplaceInquiry.findFirst({
        where: input.token
          ? { emailVerificationToken: input.token }
          : { ...(input.id ? { id: input.id } : {}), ...(input.email ? { customerEmail: input.email } : {}), emailVerificationCode: input.code },
      });
      if (!inq) return fail("Invalid verification code or link. Please double-check and try again.", 400);
      if (!inq.emailVerified) {
        if (inq.emailVerificationExpires && inq.emailVerificationExpires < now) {
          return fail("Verification code expired. Click Resend Code to get a new one.", 410);
        }
        await prisma.marketplaceInquiry.update({
          where: { id: inq.id },
          data: { emailVerified: true, status: inq.status === "PENDING_VERIFICATION" ? "OPEN" : inq.status, ...CLEAR_TOKENS },
        });
      }
      verifiedInquiryId = inq.id;
      verifiedReferenceCode = inq.referenceCode;
      ownedTokens[inq.id] = inq.accessToken;

      invalidateMarketplaceCache();
      const snapForMatch = await snapshotForContext(ctx, { ownedTokens, vendorCookieId });
      await notifyMatchedProvidersForInquiry(
        inq, snapForMatch.vendors, Array.isArray(inq.invitedVendorEmails) ? inq.invitedVendorEmails.map(String) : []
      );
    } else {
      const v = await prisma.marketplaceVendor.findFirst({
        where: input.token
          ? { emailVerificationToken: input.token }
          : { ...(input.id ? { id: input.id } : {}), ...(input.email ? { contactEmail: input.email } : {}), emailVerificationCode: input.code },
      });
      if (!v) return fail("Invalid verification code or link. Please double-check and try again.", 400);
      if (!v.emailVerified || !v.isActive || !v.verified) {
        if (v.emailVerificationExpires && v.emailVerificationExpires < now) {
          return fail("Verification code expired. Click Resend Code to get a new one.", 410);
        }
        await prisma.marketplaceVendor.update({
          where: { id: v.id },
          data: { verified: true, emailVerified: true, isActive: true, ...CLEAR_TOKENS },
        });
        invalidateMarketplaceCache();
      }
      verifiedVendorId = v.id;
      verifiedCompanyName = v.companyName;
      vendorCookieId = v.id;
    }

    const res = ok({
      success: true, verified: true, target: input.type,
      inquiryId: verifiedInquiryId, referenceCode: verifiedReferenceCode,
      vendorId: verifiedVendorId, companyName: verifiedCompanyName,
      snapshot: await snapshotForContext(ctx, { ownedTokens, vendorCookieId }),
    });

    if (isInquiry) return setMarketplaceCookie(res, RFQ_COOKIE_NAME, JSON.stringify(ownedTokens));
    if (verifiedVendorId) return setMarketplaceCookie(res, VENDOR_COOKIE_NAME, String(verifiedVendorId));
    return res;
  }
);
