import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { fail, ok, withMarketplaceAuth } from "@/lib/api/handler";
import {
  escapeHtml,
  invalidateMarketplaceCache,
  isInquiryOwner,
  mktAttachmentArray,
  parseMarketplaceBody,
  renderMarketplaceEmail,
  snapshotForContext,
} from "@/lib/marketplace/store";
import { dispatchMarketplaceNotification } from "@/lib/marketplace/notifications";
import { absoluteUrl } from "@/lib/seo";

const messageSchema = z.object({
  message: z.string().trim().min(2, "Please enter a message.").max(600, "Message must be 600 characters or fewer."),
  quoteId: z.coerce.number().int().positive().optional(),
  attachments: mktAttachmentArray(2 * 1024 * 1024),
});

export const POST = withMarketplaceAuth(
  {
    parseIdParam: "id",
    rateLimit: { key: "mkt-msg", requests: 30, windowMs: 3_600_000 },
    errorMessage: "Unable to send message right now.",
  },
  async (ctx) => {
    const parsed = await parseMarketplaceBody(ctx.req, messageSchema, "Invalid message.");
    if (parsed.error) return parsed.error;

    const inquiry = await prisma.marketplaceInquiry.findFirst({
      where: { id: ctx.id, emailVerified: true },
      include: { quotes: { include: { vendor: true } } },
    });
    if (!inquiry) return fail("Shipping inquiry not found.", 404);

    const isCustomerOwner = isInquiryOwner(inquiry, ctx);
    if (!isCustomerOwner && !ctx.activeVendor) {
      return fail("Register as a logistics provider or open your own shipping inquiry to send messages.", 403);
    }

    const senderType = isCustomerOwner ? "CUSTOMER" : "VENDOR";
    const senderName = isCustomerOwner ? inquiry.companyName || inquiry.customerName : ctx.activeVendor!.companyName;

    await prisma.marketplaceMessage.create({
      data: {
        inquiryId: inquiry.id,
        senderType,
        senderName,
        vendorId: isCustomerOwner ? null : ctx.activeVendor!.id,
        quoteId: parsed.data.quoteId ?? null,
        shipmentRef: inquiry.trackingReference || null,
        message: parsed.data.message,
        attachments: parsed.data.attachments.length > 0 ? parsed.data.attachments : undefined,
      },
    });

    const marketplaceUrl = absoluteUrl(`/marketplace?rfqId=${inquiry.id}`);
    const quoteBox = `<blockquote style="background:#F5F9FF;border-left:4px solid #0057FF;padding:12px 16px;margin:16px 0;">${escapeHtml(parsed.data.message)}</blockquote>`;

    if (senderType === "VENDOR") {
      await dispatchMarketplaceNotification({
        recipientEmail: inquiry.customerEmail,
        recipientPhone: inquiry.customerPhone,
        inquiryId: inquiry.id,
        vendorId: ctx.activeVendor!.id,
        quoteId: parsed.data.quoteId ?? null,
        category: "MESSAGE",
        title: `New message on ${inquiry.referenceCode} from ${senderName}`,
        body: parsed.data.message,
        emailSubject: `New message on ${inquiry.referenceCode} from ${senderName}`,
        emailHtml: renderMarketplaceEmail({
          heading: "New Message on Your Shipping Inquiry",
          introHtml: `<p><strong>${escapeHtml(senderName)}</strong> posted a message on <strong>${escapeHtml(inquiry.referenceCode)}</strong>:</p>${quoteBox}`,
          ctas: [{ label: "Reply on PSS Marketplace", url: marketplaceUrl }],
        }),
        actionUrl: marketplaceUrl,
      });
    } else {
      const notifiedEmails = new Set<string>();
      const uniqueQuotes = inquiry.quotes.filter((q) => {
        if (!q.vendor?.contactEmail || notifiedEmails.has(q.vendor.contactEmail)) return false;
        notifiedEmails.add(q.vendor.contactEmail);
        return true;
      });
      await Promise.all(
        uniqueQuotes.map((q) =>
          dispatchMarketplaceNotification({
            recipientEmail: q.vendor.contactEmail,
            recipientPhone: q.vendor.contactPhone,
            inquiryId: inquiry.id,
            vendorId: q.vendorId,
            quoteId: parsed.data.quoteId ?? q.id,
            category: "MESSAGE",
            title: `Customer reply on ${inquiry.referenceCode}`,
            body: `${senderName}: ${parsed.data.message}`,
            emailSubject: `Customer reply on ${inquiry.referenceCode}`,
            emailHtml: renderMarketplaceEmail({
              heading: `Customer Reply on ${escapeHtml(inquiry.referenceCode)}`,
              introHtml: `<p><strong>${escapeHtml(senderName)}</strong> replied:</p>${quoteBox}`,
              ctas: [{ label: "View Discussion on PSS Marketplace", url: marketplaceUrl }],
            }),
            actionUrl: marketplaceUrl,
          })
        )
      );
    }

    invalidateMarketplaceCache();
    const snapshot = await snapshotForContext(ctx, { vendorCookieId: ctx.activeVendor?.id ?? null });
    return ok({ success: true, snapshot });
  }
);
