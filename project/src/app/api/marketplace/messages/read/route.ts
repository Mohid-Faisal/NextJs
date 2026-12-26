import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { fail, ok, withMarketplaceAuth } from "@/lib/api/handler";
import { invalidateMarketplaceCache, isInquiryOwner, parseMarketplaceBody, snapshotForContext } from "@/lib/marketplace/store";

const readSchema = z.object({ inquiryId: z.coerce.number().int().positive() });

export const POST = withMarketplaceAuth(
  { errorMessage: "Unable to mark messages as read." },
  async (ctx) => {
    const parsed = await parseMarketplaceBody(ctx.req, readSchema, "Invalid inquiry ID.");
    if (parsed.error) return parsed.error;

    const inquiry = await prisma.marketplaceInquiry.findUnique({ where: { id: parsed.data.inquiryId } });
    if (!inquiry) return fail("Inquiry not found.", 404);

    const isCustomerOwner = isInquiryOwner(inquiry, ctx);
    if (!isCustomerOwner && !ctx.activeVendor) return ok({ success: true });

    await prisma.marketplaceMessage.updateMany({
      where: { inquiryId: inquiry.id, senderType: isCustomerOwner ? "VENDOR" : "CUSTOMER", isRead: false },
      data: { isRead: true, readAt: new Date() },
    });

    invalidateMarketplaceCache();
    const snapshot = await snapshotForContext(ctx, {
      vendorCookieId: ctx.activeVendor?.id ?? ctx.vendorCookieId,
    });
    return ok({ success: true, snapshot });
  }
);
