import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { ok, withMarketplaceAuth } from "@/lib/api/handler";
import { parseMarketplaceBody } from "@/lib/marketplace/store";

const TAX_RULES_TTL_MS = 60 * 1000;
let cachedRules: { rules: unknown[]; expiresAt: number } | null = null;

const upsertTaxSchema = z.object({
  countryCode: z.string().trim().min(2).max(12),
  countryName: z.string().trim().min(2).max(80),
  taxLabel: z.string().trim().min(2).max(60),
  taxRatePct: z.coerce.number().min(0).max(50),
  b2bReverseCharge: z.boolean(),
  requireBusinessTaxId: z.boolean(),
  invoicePrefix: z.string().trim().min(2).max(20),
  defaultCurrency: z.string().trim().min(3).max(6),
});

export const GET = withMarketplaceAuth(
  { loadVendor: false, errorMessage: "Unable to load tax and invoice rules." },
  async () => {
    if (cachedRules && cachedRules.expiresAt > Date.now()) {
      return NextResponse.json(
        { success: true, rules: cachedRules.rules },
        { headers: { "Cache-Control": "public, max-age=60, s-maxage=300" } }
      );
    }
    const rules = await prisma.marketplaceTaxRule.findMany({ orderBy: { countryCode: "asc" } });
    cachedRules = { rules, expiresAt: Date.now() + TAX_RULES_TTL_MS };
    return NextResponse.json(
      { success: true, rules },
      { headers: { "Cache-Control": "public, max-age=60, s-maxage=300" } }
    );
  }
);

export const PATCH = withMarketplaceAuth(
  { loadVendor: false, requireSuperAdmin: true, errorMessage: "Unable to save tax rule." },
  async ({ req }) => {
    const parsed = await parseMarketplaceBody(req, upsertTaxSchema, "Invalid tax rule.");
    if (parsed.error) return parsed.error;

    const d = parsed.data;
    const countryCode = d.countryCode.toUpperCase();
    const fields = {
      countryName: d.countryName,
      taxLabel: d.taxLabel,
      taxRatePct: d.taxRatePct,
      b2bReverseCharge: d.b2bReverseCharge,
      requireBusinessTaxId: d.requireBusinessTaxId,
      invoicePrefix: d.invoicePrefix.toUpperCase(),
      defaultCurrency: d.defaultCurrency.toUpperCase(),
    };
    const rule = await prisma.marketplaceTaxRule.upsert({
      where: { countryCode },
      update: fields,
      create: { countryCode, ...fields },
    });
    cachedRules = null;
    return ok({ success: true, rule });
  }
);
