import { prisma } from "@/lib/prisma";
import { fail, ok, withMarketplaceAuth } from "@/lib/api/handler";
import { invalidateMarketplaceCache } from "@/lib/marketplace/store";

export const POST = withMarketplaceAuth(
  { parseIdParam: "id", errorMessage: "Failed to record view" },
  async ({ id, activeVendor }) => {
    const inquiry = await prisma.marketplaceInquiry.findUnique({
      where: { id },
      select: { id: true, viewCount: true, viewedVendorIds: true, _count: { select: { quotes: true } } },
    });
    if (!inquiry) return fail("Inquiry not found", 404);

    const existingIds = Array.isArray(inquiry.viewedVendorIds)
      ? inquiry.viewedVendorIds.map(Number).filter((v) => Number.isInteger(v) && v > 0)
      : [];

    if (!activeVendor) {
      return ok({ success: true, viewCount: Math.max(inquiry.viewCount ?? 0, inquiry._count.quotes) });
    }

    if (!existingIds.includes(activeVendor.id)) {
      const updatedIds = [...existingIds, activeVendor.id];
      const viewCount = Math.max((inquiry.viewCount ?? 0) + 1, updatedIds.length, inquiry._count.quotes);
      await prisma.marketplaceInquiry.update({
        where: { id },
        data: { viewedVendorIds: updatedIds, viewCount },
      });
      invalidateMarketplaceCache();
      return ok({ success: true, viewCount });
    }

    return ok({
      success: true,
      viewCount: Math.max(inquiry.viewCount ?? 0, existingIds.length, inquiry._count.quotes),
    });
  }
);
