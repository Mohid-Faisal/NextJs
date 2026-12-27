import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { fail, ok, withMarketplaceAuth } from "@/lib/api/handler";
import {
  escapeHtml,
  invalidateMarketplaceCache,
  isInquiryOwner,
  parseMarketplaceBody,
  renderMarketplaceEmail,
  RFQ_COOKIE_NAME,
  sendMarketplaceNotification,
  setMarketplaceCookie,
  snapshotForContext,
} from "@/lib/marketplace/store";
import { absoluteUrl } from "@/lib/seo";
import {
  assertTransition,
  isValidState,
  MARKETPLACE_INQUIRY_MACHINE,
  MARKETPLACE_QUOTE_MACHINE,
} from "@/lib/stateMachines";

const awardSchema = z.object({
  quoteId: z.coerce.number().int().positive(),
  rfqToken: z.string().trim().optional(),
});

export const POST = withMarketplaceAuth(
  { loadVendor: false, parseIdParam: "id", errorMessage: "Unable to award quote right now." },
  async (ctx) => {
    const parsed = await parseMarketplaceBody(ctx.req, awardSchema, "Invalid quote selection.");
    if (parsed.error) return parsed.error;

    const inquiry = await prisma.marketplaceInquiry.findUnique({
      where: { id: ctx.id },
      include: { quotes: { include: { vendor: true } } },
    });
    if (!inquiry) return fail("Inquiry not found.", 404);

    const hasValidBodyToken = Boolean(parsed.data.rfqToken && parsed.data.rfqToken === inquiry.accessToken);
    if (!isInquiryOwner(inquiry, ctx, parsed.data.rfqToken)) {
      return fail("Only the customer who posted this shipping inquiry can award a quote.", 403);
    }

    const targetQuote = inquiry.quotes.find((q) => q.id === parsed.data.quoteId);
    if (!targetQuote) return fail("Selected quote does not belong to this inquiry.", 404);

    if (isValidState(MARKETPLACE_INQUIRY_MACHINE, inquiry.status)) {
      assertTransition(MARKETPLACE_INQUIRY_MACHINE, inquiry.status, "AWARDED");
    }
    if (isValidState(MARKETPLACE_QUOTE_MACHINE, targetQuote.status)) {
      assertTransition(MARKETPLACE_QUOTE_MACHINE, targetQuote.status, "ACCEPTED");
    }
    for (const q of inquiry.quotes) {
      if (q.id === targetQuote.id) continue;
      if (isValidState(MARKETPLACE_QUOTE_MACHINE, q.status)) {
        assertTransition(MARKETPLACE_QUOTE_MACHINE, q.status, "DECLINED", { allowSelf: true });
      }
    }

    await prisma.$transaction([
      prisma.marketplaceQuote.updateMany({ where: { inquiryId: ctx.id, id: { not: targetQuote.id } }, data: { status: "DECLINED" } }),
      prisma.marketplaceQuote.update({ where: { id: targetQuote.id }, data: { status: "ACCEPTED" } }),
      prisma.marketplaceInquiry.update({
        where: { id: ctx.id },
        data: {
          status: "AWARDED",
          awardedQuoteId: targetQuote.id,
          shipmentStage: "AWARDED",
          journeyEvents: [
            {
              stage: "AWARDED",
              location: `${inquiry.originCity}, ${inquiry.originCountry}`,
              note: `Shipment awarded to ${targetQuote.vendor.companyName} (${targetQuote.currency} ${targetQuote.price.toLocaleString()}).`,
              actorName: inquiry.companyName || inquiry.customerName,
              createdAt: new Date().toISOString(),
            },
          ],
        },
      }),
    ]);

    invalidateMarketplaceCache();
    const effectiveOwnedTokens = hasValidBodyToken
      ? { ...ctx.ownedRfqTokens, [inquiry.id]: inquiry.accessToken }
      : ctx.ownedRfqTokens;
    const snapshot = await snapshotForContext(ctx, { ownedTokens: effectiveOwnedTokens });

    const marketplaceUrl = absoluteUrl("/marketplace");
    const winningVendor = targetQuote.vendor;

    await Promise.all([
      sendMarketplaceNotification({
        to: winningVendor.contactEmail,
        subject: `Quote Accepted: ${inquiry.referenceCode} (${inquiry.originCity} to ${inquiry.destinationCity})`,
        html: renderMarketplaceEmail({
          heading: "Congratulations — Your Quotation Was Accepted!",
          headingColor: "#059669",
          introHtml: `<p>Your quote of <strong>${escapeHtml(targetQuote.currency)} ${targetQuote.price.toLocaleString()}</strong> for <strong>${escapeHtml(inquiry.referenceCode)}</strong> (${escapeHtml(inquiry.originCity)}, ${escapeHtml(inquiry.originCountry)} to ${escapeHtml(inquiry.destinationCity)}, ${escapeHtml(inquiry.destinationCountry)}) has been awarded.</p>`,
          boxStyle: "background:#ECFDF5;border:1px solid #A7F3D0;border-radius:8px;padding:16px;margin:16px 0;",
          boxHtml: `<p style="margin:0 0 6px;"><strong>Customer:</strong> ${escapeHtml(inquiry.customerName)}${inquiry.companyName ? ` (${escapeHtml(inquiry.companyName)})` : ""}</p><p style="margin:0 0 6px;"><strong>Email:</strong> ${escapeHtml(inquiry.customerEmail)}</p>${inquiry.customerPhone ? `<p style="margin:0;"><strong>Phone / WhatsApp:</strong> ${escapeHtml(inquiry.customerPhone)}</p>` : ""}`,
          ctas: [{ label: "Open PSS Marketplace", url: marketplaceUrl }],
        }),
        text: `Your quote for ${inquiry.referenceCode} (${targetQuote.currency} ${targetQuote.price}) was accepted by ${inquiry.customerName}. Contact: ${inquiry.customerEmail}${inquiry.customerPhone ? ` / ${inquiry.customerPhone}` : ""}.`,
      }),
      sendMarketplaceNotification({
        to: inquiry.customerEmail,
        subject: `Provider Contact Unlocked: ${winningVendor.companyName} (${inquiry.referenceCode})`,
        html: renderMarketplaceEmail({
          heading: "Winning Provider Contact Details",
          introHtml: `<p>You accepted the quote from <strong>${escapeHtml(winningVendor.companyName)}</strong> (${escapeHtml(targetQuote.currency)} ${targetQuote.price.toLocaleString()}) for <strong>${escapeHtml(inquiry.referenceCode)}</strong>.</p>`,
          boxHtml: `<p style="margin:0 0 6px;"><strong>Provider:</strong> ${escapeHtml(winningVendor.companyName)} (${escapeHtml(winningVendor.city)}, ${escapeHtml(winningVendor.country)})</p><p style="margin:0 0 6px;"><strong>Email:</strong> ${escapeHtml(winningVendor.contactEmail)}</p>${winningVendor.contactPhone ? `<p style="margin:0 0 6px;"><strong>Phone / WhatsApp:</strong> ${escapeHtml(winningVendor.contactPhone)}</p>` : ""}${winningVendor.website ? `<p style="margin:0;"><strong>Website:</strong> ${escapeHtml(winningVendor.website)}</p>` : ""}`,
          ctas: [{ label: "View Inquiry on PSS Marketplace", url: marketplaceUrl }],
        }),
        text: `You accepted ${winningVendor.companyName} for ${inquiry.referenceCode}. Contact: ${winningVendor.contactEmail}${winningVendor.contactPhone ? ` / ${winningVendor.contactPhone}` : ""}.`,
      }),
    ]);

    const res = ok({ success: true, snapshot });
    return hasValidBodyToken ? setMarketplaceCookie(res, RFQ_COOKIE_NAME, JSON.stringify(effectiveOwnedTokens)) : res;
  }
);
