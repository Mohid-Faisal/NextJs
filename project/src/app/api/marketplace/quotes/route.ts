import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { fail, ok, withMarketplaceAuth } from "@/lib/api/handler";
import {
  escapeHtml,
  invalidateMarketplaceCache,
  MKT_CURRENCY_ENUM,
  parseMarketplaceBody,
  renderMarketplaceEmail,
  snapshotForContext,
} from "@/lib/marketplace/store";
import { dispatchMarketplaceNotification } from "@/lib/marketplace/notifications";
import { absoluteUrl } from "@/lib/seo";
import { assertTransition, isValidState, MARKETPLACE_INQUIRY_MACHINE } from "@/lib/stateMachines";

const createQuoteSchema = z
  .object({
    inquiryId: z.coerce.number().int().positive(),
    price: z.coerce.number().positive("Quote price must be greater than 0.").max(10000000),
    currency: MKT_CURRENCY_ENUM.default("USD"),
    transitDaysMin: z.coerce.number().int().min(1).max(180),
    transitDaysMax: z.coerce.number().int().min(1).max(180),
    validUntil: z.string().trim().max(30).optional().default(""),
    serviceIncluded: z.string().trim().min(3, "Describe service scope (e.g. Door-to-Door DDP).").max(120),
    customsIncluded: z.boolean().default(false),
    insuranceIncluded: z.boolean().default(false),
    notes: z.string().trim().min(8, "Please include routing or handling notes (at least 8 characters).").max(800),
  })
  .refine((d) => d.transitDaysMax >= d.transitDaysMin, {
    message: "Max transit days must be greater than or equal to min transit days.",
    path: ["transitDaysMax"],
  });

export const POST = withMarketplaceAuth(
  {
    rateLimit: { key: "mkt-quote", requests: 20, windowMs: 3_600_000 },
    errorMessage: "Unable to submit quotation right now.",
  },
  async (ctx) => {
    const parsed = await parseMarketplaceBody(ctx.req, createQuoteSchema, "Invalid quotation data.");
    if (parsed.error) return parsed.error;

    const vendor = ctx.activeVendor;
    if (!vendor) {
      return fail("Please register and verify your logistics provider profile in the Marketplace before submitting a quote.", 403);
    }

    const { inquiryId, ...input } = parsed.data;
    const inquiry = await prisma.marketplaceInquiry.findFirst({ where: { id: inquiryId, emailVerified: true } });
    if (!inquiry) return fail("Shipping inquiry not found.", 404);
    if (inquiry.status === "AWARDED" || inquiry.status === "CLOSED") {
      return fail("This inquiry is already awarded or closed to new quotations.", 409);
    }
    if (inquiry.status === "OPEN") {
      assertTransition(MARKETPLACE_INQUIRY_MACHINE, inquiry.status, "QUOTED");
    } else if (isValidState(MARKETPLACE_INQUIRY_MACHINE, inquiry.status) && inquiry.status !== "QUOTED") {
      assertTransition(MARKETPLACE_INQUIRY_MACHINE, inquiry.status, "QUOTED");
    }

    const vendorPlan = await prisma.marketplacePlanConfig.findUnique({ where: { tier: vendor.subscriptionTier || "FREE" } });
    const quoteFields = {
      ...input,
      validUntil: input.validUntil || null,
      status: "SUBMITTED",
      isPriority: Boolean(vendorPlan?.priorityQuotation),
      commissionPct: vendorPlan?.commissionPct ?? 0,
    };

    const [savedQuote] = await prisma.$transaction([
      prisma.marketplaceQuote.upsert({
        where: { inquiryId_vendorId: { inquiryId: inquiry.id, vendorId: vendor.id } },
        update: quoteFields,
        create: { inquiryId: inquiry.id, vendorId: vendor.id, ...quoteFields },
      }),
      ...(inquiry.status === "OPEN" ? [prisma.marketplaceInquiry.update({ where: { id: inquiry.id }, data: { status: "QUOTED" } })] : []),
    ]);

    invalidateMarketplaceCache();
    const snapshot = await snapshotForContext(ctx, { vendorCookieId: vendor.id });
    const manageUrl = `${absoluteUrl("/marketplace")}?rfqId=${inquiry.id}&rfqToken=${encodeURIComponent(inquiry.accessToken)}`;
    const acceptUrl = `${manageUrl}&acceptQuoteId=${savedQuote.id}`;

    await dispatchMarketplaceNotification({
      recipientEmail: inquiry.customerEmail,
      recipientPhone: inquiry.customerPhone,
      inquiryId: inquiry.id,
      vendorId: vendor.id,
      quoteId: savedQuote.id,
      category: "QUOTE",
      title: `New Quote: ${input.currency} ${input.price.toLocaleString()} for ${inquiry.referenceCode}`,
      body: `${vendor.companyName} quoted ${input.currency} ${input.price.toLocaleString()} (${input.transitDaysMin}–${input.transitDaysMax} days). Accept: ${acceptUrl}`,
      emailSubject: `New quote received for ${inquiry.referenceCode} (${vendor.companyName})`,
      emailHtml: renderMarketplaceEmail({
        heading: "New Competitive Quotation Received",
        introHtml: `<p><strong>${escapeHtml(vendor.companyName)}</strong> (${escapeHtml(vendor.city)}, ${escapeHtml(vendor.country)}) submitted a quote for your inquiry <strong>${escapeHtml(inquiry.referenceCode)}</strong> (${escapeHtml(inquiry.originCity)} to ${escapeHtml(inquiry.destinationCity)}).</p>`,
        boxHtml: `<p style="margin:0 0 6px;"><strong>Quoted Price:</strong> ${escapeHtml(input.currency)} ${input.price.toLocaleString()}</p><p style="margin:0 0 6px;"><strong>Estimated Transit:</strong> ${input.transitDaysMin}–${input.transitDaysMax} days</p><p style="margin:0 0 6px;"><strong>Scope:</strong> ${escapeHtml(input.serviceIncluded)}</p><p style="margin:0;"><strong>Notes:</strong> ${escapeHtml(input.notes)}</p>`,
        ctas: [
          { label: "Accept This Quote", url: acceptUrl, bg: "#059669" },
          { label: "Compare All Quotes", url: manageUrl },
        ],
      }),
      actionUrl: acceptUrl,
    });

    return ok({ success: true, snapshot });
  }
);
