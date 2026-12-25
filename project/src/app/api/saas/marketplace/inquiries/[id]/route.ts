import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { createHandler, ok } from "@/lib/api/handler";
import { ensureMarketplaceReady } from "@/lib/marketplace/store";

const nullableNum = (schema: z.ZodNumber) =>
  z.preprocess((v) => (v === "" || v === null || v === undefined ? null : Number(v)), schema.nullable().optional());

const adminUpdateInquirySchema = z.object({
  customerType: z.enum(["B2B", "B2C"]).optional(),
  customerName: z.string().trim().min(2).max(80).optional(),
  companyName: z.string().trim().max(100).nullable().optional(),
  customerEmail: z.string().trim().email().max(120).optional(),
  customerPhone: z.string().trim().max(40).nullable().optional(),
  serviceMode: z.enum(["COURIER_PARCEL", "AIR_FREIGHT", "SEA_FCL", "SEA_LCL", "ROAD_FREIGHT", "RAIL_FREIGHT"]).optional(),
  cargoType: z.string().trim().min(2).max(80).optional(),
  originCountry: z.string().trim().min(2).max(60).optional(),
  originCity: z.string().trim().min(2).max(60).optional(),
  destinationCountry: z.string().trim().min(2).max(60).optional(),
  destinationCity: z.string().trim().min(2).max(60).optional(),
  weightKg: z.coerce.number().positive().max(500000).optional(),
  volumeCbm: nullableNum(z.number().nonnegative().max(10000)),
  pieces: z.coerce.number().int().min(1).max(100000).optional(),
  incoterm: z.enum(["DDP", "DAP", "CIF", "FOB", "EXW"]).optional(),
  budgetMax: nullableNum(z.number().positive().max(10000000)),
  currency: z.enum(["USD", "PKR", "EUR", "GBP", "AED"]).optional(),
  notes: z.string().trim().min(5).max(1200).optional(),
  status: z.enum(["PENDING_VERIFICATION", "OPEN", "QUOTED", "AWARDED", "CLOSED"]).optional(),
  emailVerified: z.boolean().optional(),
});

export const PATCH = createHandler(
  { auth: "superAdmin", parseIdParam: "id", bodySchema: adminUpdateInquirySchema, errorMessage: "Failed to update inquiry." },
  async ({ id, body }) => {
    await ensureMarketplaceReady();
    const { companyName, customerPhone, emailVerified, ...rest } = body;
    const updated = await prisma.marketplaceInquiry.update({
      where: { id },
      data: {
        ...rest,
        ...(companyName !== undefined && { companyName: companyName || null }),
        ...(customerPhone !== undefined && { customerPhone: customerPhone || null }),
        ...(emailVerified !== undefined && {
          emailVerified,
          ...(emailVerified ? { emailVerificationCode: null, emailVerificationToken: null, emailVerificationExpires: null } : {}),
        }),
      },
    });
    return ok({ success: true, inquiry: updated });
  }
);

export const DELETE = createHandler(
  { auth: "superAdmin", parseIdParam: "id", errorMessage: "Failed to delete inquiry." },
  async ({ id }) => {
    await ensureMarketplaceReady();
    await prisma.marketplaceInquiry.delete({ where: { id } });
    return ok({ success: true, deletedId: id });
  }
);
