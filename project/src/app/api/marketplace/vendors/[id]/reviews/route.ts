import crypto from "node:crypto";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { fail, ok, withMarketplaceAuth } from "@/lib/api/handler";
import { invalidateMarketplaceCache, parseMarketplaceBody, snapshotForContext } from "@/lib/marketplace/store";
import type { VendorReview } from "@/lib/marketplace/types";

const reviewSchema = z.object({
  authorName: z.string().trim().min(2, "Your name is required.").max(80),
  company: z.string().trim().max(100).optional().default(""),
  rating: z.coerce.number().min(1).max(5),
  comment: z.string().trim().min(10, "Please share at least 10 characters.").max(600),
});

export const POST = withMarketplaceAuth(
  {
    loadVendor: false,
    parseIdParam: "id",
    rateLimit: { key: "mkt-vendor-review", requests: 10, windowMs: 3_600_000 },
    errorMessage: "Unable to submit review right now.",
  },
  async (ctx) => {
    const parsed = await parseMarketplaceBody(ctx.req, reviewSchema, "Invalid review.");
    if (parsed.error) return parsed.error;

    const vendor = await prisma.marketplaceVendor.findUnique({ where: { id: ctx.id } });
    if (!vendor) return fail("Provider not found.", 404);

    const existingReviews = Array.isArray(vendor.reviews) ? (vendor.reviews as unknown as VendorReview[]) : [];
    const newReview: VendorReview = {
      id: crypto.randomUUID(),
      authorName: parsed.data.authorName,
      company: parsed.data.company || null,
      rating: Number(parsed.data.rating.toFixed(1)),
      comment: parsed.data.comment,
      createdAt: new Date().toISOString(),
    };

    const nextReviews = [newReview, ...existingReviews].slice(0, 50);
    const rating = Number(
      (nextReviews.reduce((sum, r) => sum + Number(r.rating || 5), 0) / nextReviews.length).toFixed(1)
    );

    await prisma.marketplaceVendor.update({ where: { id: ctx.id }, data: { reviews: nextReviews, rating } });
    invalidateMarketplaceCache();
    return ok({ success: true, snapshot: await snapshotForContext(ctx) });
  }
);
