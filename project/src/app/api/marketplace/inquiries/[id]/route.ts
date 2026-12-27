import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { isSuperAdmin } from "@/lib/core/auth";
import { fail, ok, withMarketplaceAuth, type MarketplaceContext } from "@/lib/api/handler";
import {
  invalidateMarketplaceCache,
  isInquiryOwner,
  MKT_CURRENCY_ENUM,
  MKT_INCOTERM_ENUM,
  MKT_SERVICE_MODE_ENUM,
  optionalNonNegNumber,
  optionalPositiveNumber,
  parseMarketplaceBody,
  RFQ_COOKIE_NAME,
  setMarketplaceCookie,
  snapshotForContext,
} from "@/lib/marketplace/store";
import { assertTransition, isValidState, MARKETPLACE_INQUIRY_MACHINE } from "@/lib/stateMachines";

const updateInquirySchema = z.object({
  customerType: z.enum(["B2B", "B2C"]).optional(),
  customerName: z.string().trim().min(2).max(80).optional(),
  companyName: z.string().trim().max(100).optional(),
  customerPhone: z.string().trim().max(40).optional(),
  serviceMode: MKT_SERVICE_MODE_ENUM.optional(),
  cargoType: z.string().trim().min(2).max(80).optional(),
  originCountry: z.string().trim().min(2).max(60).optional(),
  originCity: z.string().trim().min(2).max(60).optional(),
  originPostalCode: z.string().trim().max(24).optional(),
  destinationCountry: z.string().trim().min(2).max(60).optional(),
  destinationCity: z.string().trim().min(2).max(60).optional(),
  destinationPostalCode: z.string().trim().max(24).optional(),
  weightKg: z.coerce.number().positive().max(500000).optional(),
  volumeCbm: optionalNonNegNumber(10000, true),
  pieces: z.coerce.number().int().min(1).max(100000).optional(),
  incoterm: MKT_INCOTERM_ENUM.optional(),
  targetDate: z.string().trim().max(30).optional(),
  expiresAt: z.string().trim().max(30).optional(),
  visibility: z.enum(["PUBLIC", "PRIVATE", "INVITE_ONLY"]).optional(),
  budgetMax: optionalPositiveNumber(10000000, true),
  currency: MKT_CURRENCY_ENUM.optional(),
  notes: z.string().trim().min(10).max(1200).optional(),
  status: z.enum(["DRAFT", "OPEN", "QUOTED", "CLOSED", "CANCELLED"]).optional(),
});

async function loadOwnedInquiry(ctx: MarketplaceContext, awardedMsg: string) {
  const inquiry = await prisma.marketplaceInquiry.findUnique({ where: { id: ctx.id } });
  if (!inquiry) return { error: fail("Shipping inquiry not found.", 404), inquiry: null };
  const admin = Boolean(ctx.session && isSuperAdmin(ctx.session));
  if (!isInquiryOwner(inquiry, ctx) && !admin) {
    return { error: fail("Only the inquiry owner or platform administrator can modify this inquiry.", 403), inquiry: null };
  }
  if (inquiry.status === "AWARDED" && !admin) {
    return { error: fail(awardedMsg, 409), inquiry: null };
  }
  return { error: null, inquiry };
}

export const PATCH = withMarketplaceAuth(
  {
    loadVendor: false,
    parseIdParam: "id",
    rateLimit: { key: "mkt-inq-edit", requests: 30, windowMs: 3_600_000 },
    errorMessage: "Failed to update shipping inquiry.",
  },
  async (ctx) => {
    const owned = await loadOwnedInquiry(ctx, "Awarded inquiries cannot be edited by the shipper.");
    if (owned.error) return owned.error;

    const parsed = await parseMarketplaceBody(ctx.req, updateInquirySchema, "Invalid inquiry update.");
    if (parsed.error) return parsed.error;

    const input = parsed.data;
    if (
      input.status !== undefined &&
      isValidState(MARKETPLACE_INQUIRY_MACHINE, owned.inquiry.status)
    ) {
      assertTransition(MARKETPLACE_INQUIRY_MACHINE, owned.inquiry.status, input.status, { allowSelf: true });
    }
    const nullableKeys = new Set([
      "companyName", "customerPhone", "originPostalCode", "destinationPostalCode", "targetDate", "expiresAt",
    ]);
    const data: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(input)) {
      if (v !== undefined) data[k] = nullableKeys.has(k) ? (v || null) : v;
    }

    await prisma.marketplaceInquiry.update({ where: { id: owned.inquiry.id }, data });
    invalidateMarketplaceCache();
    const snapshot = await snapshotForContext(ctx);
    return ok({ success: true, inquiryId: owned.inquiry.id, snapshot });
  }
);

export const DELETE = withMarketplaceAuth(
  {
    loadVendor: false,
    parseIdParam: "id",
    rateLimit: { key: "mkt-inq-del", requests: 20, windowMs: 3_600_000 },
    errorMessage: "Failed to delete shipping inquiry.",
  },
  async (ctx) => {
    const owned = await loadOwnedInquiry(ctx, "Awarded inquiries cannot be deleted once awarded.");
    if (owned.error) return owned.error;

    await prisma.marketplaceInquiry.delete({ where: { id: owned.inquiry.id } });
    invalidateMarketplaceCache();
    const nextTokens = { ...ctx.ownedRfqTokens };
    delete nextTokens[owned.inquiry.id];

    const snapshot = await snapshotForContext(ctx, { ownedTokens: nextTokens });
    const res = ok({ success: true, deletedId: owned.inquiry.id, snapshot });
    return setMarketplaceCookie(res, RFQ_COOKIE_NAME, JSON.stringify(nextTokens));
  }
);
