import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { fail, ok, withMarketplaceAuth } from "@/lib/api/handler";
import {
  escapeHtml,
  invalidateMarketplaceCache,
  isInquiryOwner,
  parseMarketplaceBody,
  renderMarketplaceEmail,
  sendMarketplaceNotification,
  snapshotForContext,
} from "@/lib/marketplace/store";
import { absoluteUrl } from "@/lib/seo";
import {
  assertTransition,
  isValidState,
  MARKETPLACE_NEGOTIATION_MACHINE,
  MARKETPLACE_QUOTE_MACHINE,
} from "@/lib/stateMachines";

const negotiateSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("CUSTOMER_COUNTER"),
    counterPrice: z.coerce.number().positive("Counter-offer price must be greater than 0.").max(10000000),
    counterNote: z.string().trim().max(600).optional().default(""),
    rfqToken: z.string().trim().optional(),
  }),
  z.object({
    action: z.literal("VENDOR_REVISE"),
    revisedPrice: z.coerce.number().positive("Revised price must be greater than 0.").max(10000000),
    revisedNote: z.string().trim().max(600).optional().default(""),
  }),
]);

export const POST = withMarketplaceAuth(
  { parseIdParam: "id", errorMessage: "Unable to process price negotiation right now." },
  async (ctx) => {
    const parsed = await parseMarketplaceBody(ctx.req, negotiateSchema, "Invalid negotiation request.");
    if (parsed.error) return parsed.error;

    const quote = await prisma.marketplaceQuote.findUnique({ where: { id: ctx.id }, include: { inquiry: true, vendor: true } });
    if (!quote) return fail("Quotation not found.", 404);
    if (quote.inquiry.status === "AWARDED" || quote.inquiry.status === "CLOSED") {
      return fail("This inquiry is already awarded or closed.", 409);
    }

    if (parsed.data.action === "CUSTOMER_COUNTER") {
      if (!isInquiryOwner(quote.inquiry, ctx, parsed.data.rfqToken)) {
        return fail("Only the inquiry owner can propose a counter-offer.", 403);
      }
      if (isValidState(MARKETPLACE_QUOTE_MACHINE, quote.status)) {
        assertTransition(MARKETPLACE_QUOTE_MACHINE, quote.status, "NEGOTIATING", { allowSelf: true });
      }
      if (
        quote.negotiationStatus &&
        isValidState(MARKETPLACE_NEGOTIATION_MACHINE, quote.negotiationStatus)
      ) {
        assertTransition(MARKETPLACE_NEGOTIATION_MACHINE, quote.negotiationStatus, "CUSTOMER_COUNTERED", { allowSelf: true });
      }
      const { counterPrice, counterNote } = parsed.data;
      const noteText = counterNote || `Proposed counter-offer of ${quote.currency} ${counterPrice.toLocaleString()}`;

      await prisma.$transaction([
        prisma.marketplaceQuote.update({
          where: { id: quote.id },
          data: { counterPrice, counterNote: counterNote || null, negotiationStatus: "CUSTOMER_COUNTERED", status: "NEGOTIATING" },
        }),
        prisma.marketplaceMessage.create({
          data: {
            inquiryId: quote.inquiryId, senderType: "CUSTOMER",
            senderName: quote.inquiry.companyName || quote.inquiry.customerName,
            message: `[Counter-Offer to ${quote.vendor.companyName}: ${quote.currency} ${counterPrice.toLocaleString()}] ${noteText}`,
          },
        }),
      ]);

      const url = absoluteUrl("/marketplace");
      await sendMarketplaceNotification({
        to: quote.vendor.contactEmail,
        subject: `Counter-offer received for ${quote.inquiry.referenceCode} (${quote.currency} ${counterPrice.toLocaleString()})`,
        html: renderMarketplaceEmail({
          heading: "Customer Counter-Offer Received",
          introHtml: `<p>The customer on <strong>${escapeHtml(quote.inquiry.referenceCode)}</strong> proposed a counter-offer of <strong>${escapeHtml(quote.currency)} ${counterPrice.toLocaleString()}</strong> against your quote of ${escapeHtml(quote.currency)} ${quote.price.toLocaleString()}.</p>${counterNote ? `<p><strong>Note:</strong> ${escapeHtml(counterNote)}</p>` : ""}`,
          ctas: [{ label: "Respond or Revise Quote", url }],
        }),
        text: `Counter-offer on ${quote.inquiry.referenceCode}: ${quote.currency} ${counterPrice}. Respond at ${url}`,
      });
    } else {
      if (!ctx.activeVendor || ctx.activeVendor.id !== quote.vendorId) {
        return fail("Only the quoting provider can revise this quotation.", 403);
      }
      if (isValidState(MARKETPLACE_QUOTE_MACHINE, quote.status)) {
        assertTransition(MARKETPLACE_QUOTE_MACHINE, quote.status, "SUBMITTED", { allowSelf: true });
      }
      if (
        quote.negotiationStatus &&
        isValidState(MARKETPLACE_NEGOTIATION_MACHINE, quote.negotiationStatus)
      ) {
        assertTransition(MARKETPLACE_NEGOTIATION_MACHINE, quote.negotiationStatus, "VENDOR_REVISED", { allowSelf: true });
      }
      const { revisedPrice, revisedNote } = parsed.data;
      const noteText = revisedNote || `Revised quotation to ${quote.currency} ${revisedPrice.toLocaleString()}`;

      await prisma.$transaction([
        prisma.marketplaceQuote.update({
          where: { id: quote.id },
          data: { price: revisedPrice, counterPrice: null, counterNote: revisedNote || quote.counterNote, negotiationStatus: "VENDOR_REVISED", status: "SUBMITTED", revisedAt: new Date() },
        }),
        prisma.marketplaceMessage.create({
          data: {
            inquiryId: quote.inquiryId, senderType: "VENDOR", senderName: quote.vendor.companyName, vendorId: quote.vendorId,
            message: `[Revised Quote: ${quote.currency} ${revisedPrice.toLocaleString()}] ${noteText}`,
          },
        }),
      ]);

      const manageUrl = `${absoluteUrl("/marketplace")}?rfqId=${quote.inquiryId}&rfqToken=${encodeURIComponent(quote.inquiry.accessToken)}&acceptQuoteId=${quote.id}`;
      await sendMarketplaceNotification({
        to: quote.inquiry.customerEmail,
        subject: `Revised quote for ${quote.inquiry.referenceCode} from ${quote.vendor.companyName}`,
        html: renderMarketplaceEmail({
          heading: "Provider Submitted a Revised Quotation",
          introHtml: `<p><strong>${escapeHtml(quote.vendor.companyName)}</strong> updated their quote for <strong>${escapeHtml(quote.inquiry.referenceCode)}</strong> to <strong>${escapeHtml(quote.currency)} ${revisedPrice.toLocaleString()}</strong>.</p>${revisedNote ? `<p><strong>Provider Note:</strong> ${escapeHtml(revisedNote)}</p>` : ""}`,
          ctas: [{ label: "Review &amp; Accept Revised Quote", url: manageUrl, bg: "#059669" }],
        }),
        text: `${quote.vendor.companyName} revised quote for ${quote.inquiry.referenceCode} to ${quote.currency} ${revisedPrice}. Review at ${manageUrl}`,
      });
    }

    invalidateMarketplaceCache();
    return ok({ success: true, snapshot: await snapshotForContext(ctx) });
  }
);
