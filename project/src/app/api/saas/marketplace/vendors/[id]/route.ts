import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { createHandler, ok } from "@/lib/api/handler";
import { ensureMarketplaceReady } from "@/lib/marketplace/store";

const adminUpdateVendorSchema = z.object({
  verified: z.boolean().optional(),
  emailVerified: z.boolean().optional(),
  isActive: z.boolean().optional(),
  companyName: z.string().trim().min(2).max(100).optional(),
  contactEmail: z.string().trim().email().max(120).optional(),
  contactPhone: z.string().trim().max(40).nullable().optional(),
  description: z.string().trim().min(10).max(800).optional(),
  completedShipments: z.coerce.number().int().min(0).max(10000000).optional(),
});

export const PATCH = createHandler(
  { auth: "superAdmin", parseIdParam: "id", bodySchema: adminUpdateVendorSchema, errorMessage: "Failed to update vendor." },
  async ({ id, body }) => {
    await ensureMarketplaceReady();
    const { contactPhone, emailVerified, ...rest } = body;
    const updated = await prisma.marketplaceVendor.update({
      where: { id },
      data: {
        ...rest,
        ...(contactPhone !== undefined && { contactPhone: contactPhone || null }),
        ...(emailVerified !== undefined && {
          emailVerified,
          ...(emailVerified ? { emailVerificationCode: null, emailVerificationToken: null, emailVerificationExpires: null } : {}),
        }),
      },
    });
    return ok({ success: true, vendor: updated });
  }
);

export const DELETE = createHandler(
  { auth: "superAdmin", parseIdParam: "id", errorMessage: "Failed to delete vendor." },
  async ({ id }) => {
    await ensureMarketplaceReady();
    await prisma.marketplaceVendor.delete({ where: { id } });
    return ok({ success: true, deletedId: id });
  }
);
