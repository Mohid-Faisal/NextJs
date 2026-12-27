import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z, type ZodType } from "zod";
import { prisma } from "@/lib/prisma";
import { sendEmail } from "@/lib/email";
import { escapeHtml } from "@/lib/core/format";
import { absoluteUrl } from "@/lib/seo";
import { convertCurrency } from "./currency";
import { ensureOriginalMarketplaceData, runMarketplaceInquiryBot } from "./bot";
import { ensureFreightnetSeedData } from "./freightnetSeed";
import {
  getServiceModeLabel,
  type DashboardAnalytics,
  type JourneyEvent,
  type MarketplacePlanTier,
  type MarketplaceSnapshot,
  type PaginatedResult,
  type PublicInquiry,
  type PublicMarketplaceMessage,
  type PublicQuote,
  type PublicVendor,
  type RfqAttachment,
  type SubscriptionTier,
  type VendorReview,
} from "./types";

export { escapeHtml };
export const RFQ_COOKIE_NAME = "pss_mkt_rfqs";
export const VENDOR_COOKIE_NAME = "pss_mkt_vendor";

export const MKT_SERVICE_MODE_ENUM = z.enum([
  "COURIER_PARCEL", "AIR_FREIGHT", "SEA_FCL", "SEA_LCL", "ROAD_FREIGHT",
  "RAIL_FREIGHT", "CUSTOMS_CLEARANCE", "WAREHOUSING", "DOOR_TO_DOOR", "ECOMMERCE_FULFILLMENT",
]);
export const MKT_CURRENCY_ENUM = z.enum([
  "USD", "EUR", "GBP", "AED", "SAR", "PKR", "CNY", "SGD", "CAD", "AUD", "TRY", "INR",
]);
export const MKT_INCOTERM_ENUM = z.enum(["DDP", "DAP", "CIF", "FOB", "EXW", "FCA", "CPT", "CIP"]);
export const MKT_PROVIDER_TYPE_ENUM = z.enum([
  "COURIER", "FREIGHT_FORWARDER", "CARGO_AGENT", "AIRLINE",
  "SHIPPING_LINE", "TRANSPORT_OPERATOR", "LOGISTICS_3PL", "CUSTOMS_BROKER",
]);
export const mktAttachmentArray = (maxBytes: number) =>
  z.array(z.object({
    name: z.string().trim().max(160),
    size: z.number().nonnegative().max(maxBytes),
    type: z.string().trim().max(120),
    dataUrl: z.string().max(1500000).optional(),
  })).max(5).optional().default([]);

const optNum = (schema: z.ZodNumber, nullable: boolean) =>
  z.preprocess(
    (v) => (v === "" || v === null || v === undefined ? (nullable ? null : undefined) : Number(v)),
    nullable ? schema.nullable().optional() : schema.optional()
  );
export const optionalPositiveNumber = (max: number, nullable = false) => optNum(z.number().positive().max(max), nullable);
export const optionalNonNegNumber = (max: number, nullable = false) => optNum(z.number().nonnegative().max(max), nullable);

let tablesBootstrapped = false;
let bootstrapPromise: Promise<void> | null = null;

function parseJsonArray<T>(raw: unknown, fn: (arr: unknown[]) => T[]): T[] {
  if (Array.isArray(raw)) return fn(raw);
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return fn(parsed);
    } catch {
      return [];
    }
  }
  return [];
}

const parseStringArray = (raw: unknown) => parseJsonArray(raw, (a) => a.map((i) => String(i).trim()).filter(Boolean));
const parseVendorReviews = (raw: unknown) =>
  parseJsonArray(raw, (a) => a.filter((r): r is VendorReview => Boolean(r && typeof r === "object" && "comment" in r)));
const parseAttachments = (raw: unknown) =>
  parseJsonArray(raw, (a) => a.filter((x): x is RfqAttachment => Boolean(x && typeof x === "object" && "name" in x)));
const parseJourneyEvents = (raw: unknown) =>
  parseJsonArray(raw, (a) => a.filter((e): e is JourneyEvent => Boolean(e && typeof e === "object")));

export function parseOwnedRfqCookie(raw?: string | null): Record<number, string> {
  if (!raw) return {};
  try {
    const decoded = JSON.parse(raw);
    if (!decoded || typeof decoded !== "object") return {};
    const result: Record<number, string> = {};
    for (const [k, v] of Object.entries(decoded)) {
      const id = Number(k);
      if (Number.isInteger(id) && id > 0 && typeof v === "string" && v.length > 0) result[id] = v;
    }
    return result;
  } catch {
    return {};
  }
}

export const generateReferenceCode = () => `RFQ-${new Date().getFullYear()}-${crypto.randomInt(1000, 9999)}`;
export const generateAccessToken = () => crypto.randomBytes(16).toString("hex");
export const generateVerificationCode = () => String(crypto.randomInt(100000, 1000000));
export const generateVerificationToken = () => crypto.randomBytes(24).toString("hex");

export async function parseMarketplaceBody<T>(
  req: Request,
  schema: ZodType<T>,
  fallback = "Invalid request data."
): Promise<{ data: T; error?: never } | { data?: never; error: NextResponse }> {
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return { error: NextResponse.json({ error: parsed.error.issues[0]?.message || fallback }, { status: 400 }) };
  }
  return { data: parsed.data };
}

export function setMarketplaceCookie(res: NextResponse, name: string, value: string): NextResponse {
  res.cookies.set(name, value, {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 2_592_000,
  });
  return res;
}

export function isInquiryOwner(
  inquiry: { id: number; customerUserId: number | null; customerEmail: string; accessToken: string },
  ctx: { session: { userId?: number; email?: string | null } | null; ownedRfqTokens: Record<number, string> },
  extraToken?: string | null
): boolean {
  const email = ctx.session?.email?.trim().toLowerCase();
  return Boolean(
    (ctx.session?.userId !== undefined && inquiry.customerUserId === ctx.session.userId) ||
      (email && inquiry.customerEmail.toLowerCase() === email) ||
      (ctx.ownedRfqTokens[inquiry.id] && ctx.ownedRfqTokens[inquiry.id] === inquiry.accessToken) ||
      (extraToken && extraToken === inquiry.accessToken)
  );
}

export function snapshotForContext(
  ctx: { session: { userId?: number; organizationId?: number; email?: string | null } | null; ownedRfqTokens: Record<number, string>; vendorCookieId: number | null },
  overrides?: { ownedTokens?: Record<number, string>; vendorCookieId?: number | null }
): Promise<MarketplaceSnapshot> {
  return getMarketplaceSnapshot({
    ownedTokens: overrides?.ownedTokens ?? ctx.ownedRfqTokens,
    sessionUserId: ctx.session?.userId ?? null,
    sessionOrgId: ctx.session?.organizationId ?? null,
    sessionEmail: ctx.session?.email ?? null,
    vendorCookieId: overrides?.vendorCookieId !== undefined ? overrides.vendorCookieId : ctx.vendorCookieId,
  });
}

export function renderMarketplaceEmail(opts: {
  heading: string; headingColor?: string; introHtml: string; boxHtml?: string; boxStyle?: string;
  ctas?: { label: string; url: string; bg?: string }[]; footerHtml?: string;
}): string {
  const ctaHtml = opts.ctas?.length
    ? `<p style="margin:16px 0;">${opts.ctas.map((c) => `<a href="${c.url}" style="display:inline-block;background:${c.bg ?? "#0057FF"};color:#fff;padding:10px 18px;border-radius:6px;text-decoration:none;font-weight:bold;margin-right:8px;">${c.label}</a>`).join("")}</p>`
    : "";
  const box = opts.boxHtml
    ? `<div style="${opts.boxStyle ?? "background:#F5F9FF;border:1px solid #BFDBFE;border-radius:8px;padding:16px;margin:16px 0;"}">${opts.boxHtml}</div>`
    : "";
  return `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;color:#0B1F3A;"><h2 style="color:${opts.headingColor ?? "#0B1F3A"};margin-bottom:8px;">${opts.heading}</h2>${opts.introHtml}${box}${ctaHtml}${opts.footerHtml ?? ""}</div>`;
}

// ─── Compact Core Seed Builders ──────────────────────────────────────────────

type SeedVendorRow = [string, string, string, string, string, string[], string[], string, string, string | null, string, boolean, number, number];
type SeedQuoteRow = [number, number, number, number, string, string, boolean, boolean, string];
type SeedInquiryRow = [string, string, string, string | null, string, string, string, string, string, string, string, string, number, number, number, string, string, number, string, string, SeedQuoteRow[]];

const SEED_VENDOR_ROWS: readonly SeedVendorRow[] = [
  ["Proxima Global Air & Courier", "COURIER", "Pakistan", "PK", "Lahore", ["COURIER_PARCEL", "AIR_FREIGHT", "ROAD_FREIGHT"], ["South Asia", "Middle East & GCC", "Europe", "North America"], "quotes@psswwe.com", "+92 33 9898 4321", "https://psswwe.com", "Express international courier, customs-cleared air cargo, and multi-branch dispatch coverage linking South Asia with Gulf, UK, EU, and North America.", true, 4.9, 1420],
  ["GulfHorizon Freight & Customs LLC", "FREIGHT_FORWARDER", "United Arab Emirates", "AE", "Dubai", ["AIR_FREIGHT", "SEA_FCL", "SEA_LCL", "COURIER_PARCEL"], ["Middle East & GCC", "South Asia", "Africa", "Europe"], "desk@gulfhorizon-example.ae", "+971 4 555 0192", null, "Jebel Ali port and DXB air-cargo consolidator specializing in door-to-door DDP freight across GCC, East Africa, and South Asia.", true, 4.9, 980],
  ["NorthSea Maritime & Container Lines", "SHIPPING_LINE", "Netherlands", "NL", "Rotterdam", ["SEA_FCL", "SEA_LCL"], ["Europe", "North America", "Asia-Pacific", "Middle East & GCC"], "charter@northseamaritime-example.nl", "+31 10 555 0144", null, "20ft/40ft FCL container slots and weekly LCL consolidation out of Rotterdam, Hamburg, and Antwerp to global deep-water ports.", true, 4.8, 2150],
  ["ThamesBridge Cargo Agents Ltd", "CARGO_AGENT", "United Kingdom", "GB", "London", ["AIR_FREIGHT", "COURIER_PARCEL", "ROAD_FREIGHT"], ["Europe", "North America", "Middle East & GCC", "South Asia"], "imports@thamesbridge-example.co.uk", "+44 20 7946 0821", null, "LHR Heathrow import/export customs brokerage, bonded warehousing, and commercial e-commerce DDP distribution across the UK and EU.", true, 4.8, 760],
  ["PacificGate 3PL & Air Express", "LOGISTICS_3PL", "Singapore", "SG", "Singapore", ["AIR_FREIGHT", "SEA_LCL", "SEA_FCL", "COURIER_PARCEL"], ["Asia-Pacific", "North America", "Middle East & GCC", "Europe"], "rfq@pacificgate-example.sg", "+65 6789 0114", null, "ASEAN multi-carrier air & ocean consolidation hub connecting Shenzhen, Singapore, Kuala Lumpur, and Melbourne with global buyers.", true, 4.7, 640],
  ["AtlanticBridge Freight Systems", "FREIGHT_FORWARDER", "United States", "US", "Newark", ["AIR_FREIGHT", "SEA_FCL", "ROAD_FREIGHT", "COURIER_PARCEL"], ["North America", "Europe", "Latin America", "Middle East & GCC"], "bids@atlanticbridge-example.us", "+1 201 555 0178", null, "US East Coast air/ocean forwarding, ISF customs filing, and nationwide FTL/LTL pallet drayage from Newark and Savannah ports.", true, 4.8, 890],
  ["RheinExpress Road & Air Cargo", "CARGO_AGENT", "Germany", "DE", "Frankfurt", ["AIR_FREIGHT", "ROAD_FREIGHT", "COURIER_PARCEL"], ["Europe", "Middle East & GCC", "North America"], "ops@rheinexpress-example.de", "+49 69 555 0123", null, "FRA airport priority cargo handling and cross-border European road freight with temperature-controlled healthcare and industrial options.", true, 4.7, 540],
  ["SavannahLink Africa Logistics", "COURIER", "Nigeria", "NG", "Lagos", ["COURIER_PARCEL", "AIR_FREIGHT", "SEA_LCL"], ["Africa", "Europe", "Middle East & GCC", "Asia-Pacific"], "desk@savannahlink-example.ng", "+234 1 555 0165", null, "West & East Africa last-mile courier distribution, customs clearance at Apapa and Murtala Muhammed Airport, and B2B commercial imports.", false, 4.6, 310],
];

const SEED_INQUIRY_ROWS: readonly SeedInquiryRow[] = [
  ["RFQ-2026-4108", "B2B", "Salman Raza", "Crescent Apparel Exports", "exports@crescent-example.pk", "+92 300 5550112", "AIR_FREIGHT", "Textiles & Apparel", "Pakistan", "Lahore", "United Kingdom", "Manchester", 480, 2.4, 24, "DDP", "2026-12-08", 2400, "QUOTED", "24 export cartons ready on standard Euro pallets. Require export clearance and door delivery to Manchester warehouse.", [
    [0, 1890, 4, 6, "2026-12-10", "Door-to-Door DDP + Export Customs", true, true, "Direct LHE-LHR freighter uplift with UK final-mile pallet van included."],
    [3, 2040, 3, 5, "2026-12-09", "Airport-to-Door Priority DDP", true, false, "Express Heathrow customs clearance with next-morning delivery into Manchester."],
    [1, 1960, 5, 7, "2026-12-12", "Sea-Air Transit via DXB", true, true, "Consolidated via Dubai hub with full cargo insurance coverage."],
  ]],
  ["RFQ-2026-4115", "B2B", "chen Wei", "Shenzhen Volt Electronics", "logistics@volt-example.cn", "+86 755 5550198", "SEA_FCL", "Commercial Electronics", "China", "Shenzhen", "United Arab Emirates", "Dubai", 11200, 28, 18, "CIF", "2026-12-15", 3500, "QUOTED", "1x 20ft FCL container (non-hazardous power adapters). Looking for direct Jebel Ali port arrival with competitive DTHC.", [
    [1, 2650, 14, 18, "2026-12-14", "20ft FCL Port-to-Port + Jebel Ali Clearance", true, false, "Weekly direct sailing Yantian to Jebel Ali with fast customs release."],
    [4, 2490, 16, 20, "2026-12-16", "20ft FCL CIF Jebel Ali", false, true, "Includes marine cargo insurance and container seal documentation."],
  ]],
  ["RFQ-2026-4122", "B2C", "Hannah Miller", null, "hannah.m@example.com", "+1 416 5550133", "COURIER_PARCEL", "Household & Personal Effects", "Canada", "Toronto", "Germany", "Munich", 28, 0.25, 2, "DAP", "2026-12-04", 420, "QUOTED", "Two double-walled boxes of personal books and clothing. Need doorstep pickup in downtown Toronto and tracking to Munich.", [
    [5, 295, 3, 5, "2026-12-06", "Express Doorstep Courier", false, true, "Includes home pickup and live parcel milestone tracking."],
    [6, 315, 2, 4, "2026-12-07", "Priority Express Door-to-Door", true, true, "Fastest transit via Frankfurt gateway with German import paperwork assistance."],
  ]],
  ["RFQ-2026-4130", "B2B", "Chidi Nwosu", "WestCoast Industrial Supply", "procurement@westcoast-example.ng", "+234 803 5550171", "SEA_LCL", "Industrial Machinery & Parts", "Germany", "Hamburg", "Nigeria", "Lagos", 1850, 5.2, 4, "CIF", "2026-12-20", 2200, "QUOTED", "4 wooden crates of CNC spare parts, ISPM-15 fumigated. Need LCL ocean consolidation to Apapa/Tin Can port.", [
    [2, 1620, 22, 27, "2026-12-18", "LCL Consolidation + Marine Insurance", false, true, "Pickup from Hamburg warehouse and weekly LCL vessel to Lagos."],
    [7, 1790, 20, 25, "2026-12-19", "Port-to-Door + Apapa Customs Clearance", true, false, "Includes Lagos customs brokerage and flatbed delivery within Lagos State."],
  ]],
  ["RFQ-2026-4139", "B2B", "Omar Al-Qahtani", "Riyadh MedTech Distributors", "supply@riyadhmed-example.sa", "+966 50 5550148", "AIR_FREIGHT", "Healthcare & Pharma", "United States", "Newark", "Saudi Arabia", "Riyadh", 320, 1.5, 10, "DDP", "2026-12-06", 3200, "OPEN", "Diagnostic clinic equipment (15–25°C ambient controlled). Seeking direct air freight quotes with Saudi customs clearance.", []],
  ["RFQ-2026-4144", "B2C", "Ayesha Siddiqui", "Lahore Craft Studio", "ayesha@lahorecraft-example.pk", "+92 321 5550188", "COURIER_PARCEL", "E-Commerce Fulfillment", "Pakistan", "Karachi", "United States", "New York", 18.5, 0.14, 1, "DDP", "2026-12-03", 280, "QUOTED", "Artisan home decor sample box for boutique buyer in Brooklyn. Need express door-to-door courier with tracking link.", [
    [0, 195, 4, 5, "2026-12-05", "Express Courier DDP + Live Tracking", true, true, "Same-day pickup in Karachi with branded live tracking link for your US buyer."],
  ]],
];

const SEED_PLANS = (
  [
    ["FREE", "Free Starter", "Basic company profile & limited RFQ access", 0, 0, 10, 1, 12, 49, 19, 3.5, false, false, false, false, false, false, ["Free customer & provider registration", "Basic company profile in global directory", "Up to 10 RFQ responses / month", "1 team seat", "Optional pay-per-lead unlock"]],
    ["PRO", "Pro Logistics", "Enhanced visibility, analytics & priority listing", 79, 758, 150, 5, 6, 29, 12, 1.5, true, true, true, false, false, false, ["Featured company directory placement", "Up to 150 RFQ responses / month", "Priority quotation badge on RFQ bids", "Corridor & win-rate analytics", "Up to 5 team seats"]],
    ["ENTERPRISE", "Enterprise Global", "Multi-employee, API access, automation & 24/7 support", 249, 2390, 10000, 50, 0, 0, 0, 0, true, true, true, true, true, true, ["Unlimited RFQ responses & 0% commission", "Up to 50 employee seats & multi-branch", "REST API & webhook automation access", "Featured listings & priority quotes included", "Dedicated 24/7 enterprise account support"]],
  ] as const
).map(([tier, name, tagline, monthlyPrice, annualPrice, monthlyRfqLimit, maxEmployees, payPerLeadPrice, featuredListingPrice, featuredRfqPrice, commissionPct, featuredListingIncluded, priorityQuotation, analyticsAccess, apiAccess, automationAccess, premiumSupport, features]) => ({
  tier, name, tagline, monthlyPrice, annualPrice, currency: "USD", monthlyRfqLimit, maxEmployees,
  payPerLeadPrice, featuredListingPrice, featuredRfqPrice, commissionPct, featuredListingIncluded,
  priorityQuotation, analyticsAccess, apiAccess, automationAccess, premiumSupport, features: [...features], isActive: true,
}));

const SEED_TAX_RULES = (
  [
    ["PK", "Pakistan", "Sales Tax / PRA", 15, false, true, "PSS-PK", "PKR"],
    ["AE", "United Arab Emirates", "UAE VAT", 5, true, true, "PSS-AE", "AED"],
    ["SA", "Saudi Arabia", "ZATCA VAT", 15, true, true, "PSS-SA", "SAR"],
    ["GB", "United Kingdom", "UK VAT", 20, true, true, "PSS-GB", "GBP"],
    ["DE", "Germany", "MwSt / VAT", 19, true, true, "PSS-DE", "EUR"],
    ["US", "United States", "Federal Freight Tax", 0, true, false, "PSS-US", "USD"],
    ["GLOBAL", "International / Export", "Zero-Rated Export", 0, true, false, "PSS-INTL", "USD"],
  ] as const
).map(([countryCode, countryName, taxLabel, taxRatePct, b2bReverseCharge, requireBusinessTaxId, invoicePrefix, defaultCurrency]) => ({
  countryCode, countryName, taxLabel, taxRatePct, b2bReverseCharge, requireBusinessTaxId, invoicePrefix, defaultCurrency,
}));

export function buildCoreSeedData() {
  const vendors = SEED_VENDOR_ROWS.map(([companyName, providerType, country, countryCode, city, serviceModes, regionsServed, contactEmail, contactPhone, website, description, verified, rating, completedShipments]) => ({
    companyName, providerType, country, countryCode, city, serviceModes, regionsServed, contactEmail, contactPhone, website, description, verified, rating, completedShipments,
  }));
  return { vendors, inquiries: SEED_INQUIRY_ROWS, plans: SEED_PLANS, taxRules: SEED_TAX_RULES };
}

async function seedMarketplaceIfEmpty() {
  if ((await prisma.marketplaceVendor.count()) > 0) return;
  const createdVendors = [];
  for (const v of buildCoreSeedData().vendors) createdVendors.push(await prisma.marketplaceVendor.create({ data: v }));

  for (const [referenceCode, customerType, customerName, companyName, customerEmail, customerPhone, serviceMode, cargoType, originCountry, originCity, destinationCountry, destinationCity, weightKg, volumeCbm, pieces, incoterm, targetDate, budgetMax, status, notes, quotes] of SEED_INQUIRY_ROWS) {
    const created = await prisma.marketplaceInquiry.create({
      data: {
        referenceCode, customerType, customerName, companyName, customerEmail, customerPhone,
        accessToken: generateAccessToken(), serviceMode, cargoType, originCountry, originCity,
        destinationCountry, destinationCity, weightKg, volumeCbm, pieces, incoterm, targetDate,
        budgetMax, currency: "USD", notes, status,
      },
    });
    for (const [vendorIdx, price, transitDaysMin, transitDaysMax, validUntil, serviceIncluded, customsIncluded, insuranceIncluded, qNotes] of quotes) {
      await prisma.marketplaceQuote.create({
        data: {
          inquiryId: created.id, vendorId: createdVendors[vendorIdx].id, price, currency: "USD",
          transitDaysMin, transitDaysMax, validUntil, serviceIncluded, customsIncluded, insuranceIncluded, notes: qNotes,
        },
      });
    }
  }
}

/** Lightweight idempotent marketplace bootstrap (all 8 models managed by Prisma schema). */
export async function ensureMarketplaceReady(): Promise<void> {
  if (tablesBootstrapped) return;
  if (bootstrapPromise) return bootstrapPromise;

  bootstrapPromise = (async () => {
    const [planCount, taxCount] = await Promise.all([
      prisma.marketplacePlanConfig.count(),
      prisma.marketplaceTaxRule.count(),
    ]);
    if (planCount === 0) await prisma.marketplacePlanConfig.createMany({ data: SEED_PLANS, skipDuplicates: true });
    if (taxCount === 0) await prisma.marketplaceTaxRule.createMany({ data: SEED_TAX_RULES, skipDuplicates: true });

    await seedMarketplaceIfEmpty();
    await ensureOriginalMarketplaceData();
    await ensureFreightnetSeedData();

    await prisma.marketplaceVendor.updateMany({
      where: { companyName: { in: ["PSS World wide Express", "PSS Worldwide Express", "PSS World Wide Express"] }, completedShipments: 0 },
      data: { completedShipments: 3833 },
    });
    tablesBootstrapped = true;
  })().catch((err) => {
    bootstrapPromise = null;
    throw err;
  });

  return bootstrapPromise;
}

export async function sendMarketplaceVerificationEmail(opts: {
  to: string; target: "inquiry" | "vendor"; label: string; code: string; token: string;
}): Promise<void> {
  const verifyUrl = absoluteUrl(`/marketplace?verifyType=${opts.target}&token=${encodeURIComponent(opts.token)}`);
  const title = opts.target === "inquiry"
    ? `Verify your email to publish inquiry ${opts.label}`
    : `Verify your email to activate vendor profile (${opts.label})`;

  await sendEmail({
    to: opts.to,
    subject: `[PSS Marketplace] ${title}`,
    html: renderMarketplaceEmail({
      heading: "Verify Your Email Address",
      introHtml: `<p style="color:#475569;line-height:1.6;">Thank you for using the PSS Global Courier, Cargo &amp; Freight Marketplace. To publish <strong>${escapeHtml(opts.label)}</strong> live on the site, enter the verification code below or click the confirmation button (valid for 30 minutes).</p>`,
      boxStyle: "background:#F0F6FF;border:1px solid #BFDBFE;border-radius:10px;padding:18px;text-align:center;margin:20px 0;",
      boxHtml: `<div style="font-size:12px;text-transform:uppercase;letter-spacing:1.2px;color:#475569;margin-bottom:6px;">Your 6-Digit Verification Code</div><div style="font-size:32px;font-weight:800;letter-spacing:6px;color:#0057FF;">${escapeHtml(opts.code)}</div>`,
      ctas: [{ label: "Verify &amp; Publish Now", url: verifyUrl }],
      footerHtml: `<p style="font-size:12px;color:#64748B;">Note: Registered Proxima Smart Solutions SaaS members are verified automatically when signed in.</p>`,
    }),
    text: `${title}\n\nVerification Code: ${opts.code}\nOr verify directly at: ${verifyUrl}\nThis code expires in 30 minutes.`,
  });
}

export async function sendMarketplaceNotification(opts: { to: string | null | undefined; subject: string; html: string; text: string }): Promise<void> {
  const email = opts.to?.trim();
  if (!email || /-example\.|@demo\.psswwe\.com$/i.test(email)) return;
  try {
    await sendEmail({ to: email, subject: opts.subject, html: opts.html, text: opts.text });
  } catch (err) {
    console.error("Marketplace notification email skipped:", err);
  }
}

export async function findActiveVendorForSession(opts: {
  sessionOrgId?: number | null; sessionUserId?: number | null; sessionEmail?: string | null; vendorCookieId?: number | null;
}) {
  const normalizedEmail = opts.sessionEmail?.trim().toLowerCase() || "";
  const or: Record<string, unknown>[] = [];
  if (opts.sessionOrgId) or.push({ organizationId: opts.sessionOrgId });
  if (opts.sessionUserId) or.push({ userId: opts.sessionUserId });
  if (normalizedEmail) or.push({ contactEmail: opts.sessionEmail!.trim() });
  if (opts.vendorCookieId) or.push({ id: opts.vendorCookieId });
  if (or.length === 0) return null;

  const matches = await prisma.marketplaceVendor.findMany({
    where: { isActive: true, emailVerified: true, OR: or },
  });
  if (matches.length === 0) return null;
  if (matches.length === 1) return matches[0];

  return (
    (opts.sessionOrgId ? matches.find((v) => v.organizationId === opts.sessionOrgId) : undefined) ??
    (opts.sessionUserId ? matches.find((v) => v.userId === opts.sessionUserId) : undefined) ??
    (normalizedEmail ? matches.find((v) => v.contactEmail.toLowerCase() === normalizedEmail) : undefined) ??
    (opts.vendorCookieId ? matches.find((v) => v.id === opts.vendorCookieId) : undefined) ??
    matches[0]
  );
}

const VENDOR_PUBLIC_SELECT = {
  id: true,
  organizationId: true,
  userId: true,
  companyName: true,
  providerType: true,
  country: true,
  countryCode: true,
  city: true,
  headquarters: true,
  operatingCountries: true,
  serviceModes: true,
  regionsServed: true,
  website: true,
  logoUrl: true,
  contactEmail: true,
  contactPhone: true,
  registrationNumber: true,
  yearsInOperation: true,
  responseRatePct: true,
  avgResponseHours: true,
  serviceAvailability: true,
  priceRangeTier: true,
  typicalDeliveryDays: true,
  reviews: true,
  description: true,
  verified: true,
  rating: true,
  completedShipments: true,
  subscriptionTier: true,
  billingCycle: true,
  isFeatured: true,
  leadCredits: true,
  _count: { select: { quotes: true } },
} as const;

const QUOTE_VENDOR_SELECT = {
  id: true,
  companyName: true,
  providerType: true,
  country: true,
  countryCode: true,
  city: true,
  verified: true,
  rating: true,
  completedShipments: true,
  contactEmail: true,
  contactPhone: true,
  website: true,
} as const;

const INQUIRY_SNAPSHOT_SELECT = {
  id: true,
  referenceCode: true,
  customerType: true,
  customerSegment: true,
  customerName: true,
  companyName: true,
  customerEmail: true,
  customerPhone: true,
  customerUserId: true,
  accessToken: true,
  serviceMode: true,
  cargoType: true,
  originCountry: true,
  originCity: true,
  originPostalCode: true,
  destinationCountry: true,
  destinationCity: true,
  destinationPostalCode: true,
  pickupRequired: true,
  deliveryRequired: true,
  weightKg: true,
  lengthCm: true,
  widthCm: true,
  heightCm: true,
  chargeableWeightKg: true,
  volumeCbm: true,
  pieces: true,
  incoterm: true,
  targetDate: true,
  preferredDeliveryTime: true,
  expiresAt: true,
  visibility: true,
  invitedVendorEmails: true,
  insuranceRequired: true,
  customsRequired: true,
  specialHandling: true,
  attachments: true,
  budgetMax: true,
  currency: true,
  notes: true,
  status: true,
  isFeatured: true,
  awardedQuoteId: true,
  shipmentStage: true,
  trackingReference: true,
  journeyEvents: true,
  viewCount: true,
  createdAt: true,
  quotes: {
    orderBy: { price: "asc" as const },
    select: {
      id: true,
      inquiryId: true,
      vendorId: true,
      price: true,
      currency: true,
      transitDaysMin: true,
      transitDaysMax: true,
      validUntil: true,
      serviceIncluded: true,
      customsIncluded: true,
      insuranceIncluded: true,
      notes: true,
      status: true,
      isPriority: true,
      commissionPct: true,
      counterPrice: true,
      counterNote: true,
      negotiationStatus: true,
      revisedAt: true,
      createdAt: true,
      vendor: { select: QUOTE_VENDOR_SELECT },
    },
  },
  messages: {
    orderBy: { createdAt: "asc" as const },
    take: 50,
    select: {
      id: true,
      inquiryId: true,
      senderType: true,
      senderName: true,
      vendorId: true,
      quoteId: true,
      shipmentRef: true,
      message: true,
      attachments: true,
      isRead: true,
      readAt: true,
      createdAt: true,
    },
  },
} as const;

type RawVendorWithCount = Awaited<
  ReturnType<typeof prisma.marketplaceVendor.findMany<{ select: typeof VENDOR_PUBLIC_SELECT }>>
>[number];

type RawInquiryWithRelations = Awaited<
  ReturnType<
    typeof prisma.marketplaceInquiry.findMany<{ select: typeof INQUIRY_SNAPSHOT_SELECT }>
  >
>[number];

interface MarketplaceBaseSnapshot {
  rawInquiries: RawInquiryWithRelations[];
  rawVendors: RawVendorWithCount[];
  vendors: PublicVendor[];
  vendorById: Map<number, PublicVendor>;
  stats: MarketplaceSnapshot["stats"];
  analytics: DashboardAnalytics;
  plans: MarketplacePlanTier[];
  expiresAt: number;
}

const MARKETPLACE_CACHE_TTL_MS = 30 * 1000;
let marketplaceCacheGen = 0;
let snapshotBaseCache: MarketplaceBaseSnapshot | null = null;
let snapshotBaseInflight: Promise<MarketplaceBaseSnapshot> | null = null;
const vendorListCache = new Map<string, { data: PaginatedResult<PublicVendor>; expiresAt: number }>();

export function invalidateMarketplaceCache(): void {
  marketplaceCacheGen += 1;
  snapshotBaseCache = null;
  snapshotBaseInflight = null;
  vendorListCache.clear();
}

function mapVendorRow(v: RawVendorWithCount): PublicVendor {
  const operatingCountries = parseStringArray(v.operatingCountries);
  return {
    id: v.id, organizationId: v.organizationId, accountSource: v.organizationId || v.userId ? "SAAS" : "GUEST",
    companyName: v.companyName, providerType: v.providerType, country: v.country, countryCode: v.countryCode,
    city: v.city, headquarters: v.headquarters || `${v.city ? `${v.city}, ` : ""}${v.country}`,
    operatingCountries: operatingCountries.length > 0 ? operatingCountries : [v.country],
    serviceModes: parseStringArray(v.serviceModes), regionsServed: parseStringArray(v.regionsServed),
    website: v.website, logoUrl: v.logoUrl ?? null, contactEmail: v.contactEmail, contactPhone: v.contactPhone ?? null,
    registrationNumber: v.registrationNumber ?? null, yearsInOperation: v.yearsInOperation ?? 5,
    responseRatePct: v.responseRatePct ?? 96, avgResponseHours: v.avgResponseHours ?? 2.5,
    serviceAvailability: v.serviceAvailability ?? "24/7 Global Desk", priceRangeTier: v.priceRangeTier ?? "MID_MARKET",
    typicalDeliveryDays: v.typicalDeliveryDays ?? "2-5 Days", reviews: parseVendorReviews(v.reviews),
    description: v.description, verified: v.verified, rating: v.rating, completedShipments: v.completedShipments,
    subscriptionTier: v.subscriptionTier ?? "FREE", billingCycle: v.billingCycle ?? "MONTHLY",
    isFeatured: Boolean(v.isFeatured), leadCredits: v.leadCredits ?? 0, quoteCount: v._count?.quotes ?? 0,
  };
}

const EMPTY_STATS = {
  openInquiries: 0, totalInquiries: 0, pendingQuotations: 0, totalVendors: 0, verifiedVendors: 0,
  activeCustomers: 0, countriesCovered: 0, totalQuotes: 0, activeShipments: 0, completedShipments: 0,
  totalFreightValueUsd: 0, avgQuotesPerRfq: 0,
};

async function loadMarketplaceBaseSnapshot(): Promise<MarketplaceBaseSnapshot> {
  if (snapshotBaseCache && snapshotBaseCache.expiresAt > Date.now()) {
    return snapshotBaseCache;
  }
  if (snapshotBaseInflight) return snapshotBaseInflight;

  const genAtStart = marketplaceCacheGen;
  snapshotBaseInflight = (async () => {
    await ensureMarketplaceReady();
    await runMarketplaceInquiryBot().catch(() => null);

    const [
      rawInquiries, rawVendors, totalInquiries, openInquiries, pendingQuotations, totalVendors,
      verifiedVendors, totalQuotes, activeShipments, completedShipments, distinctCustomers,
      acceptedQuotes, latestQuotesRaw, planRows,
    ] = await Promise.all([
      prisma.marketplaceInquiry.findMany({
        where: { emailVerified: true }, orderBy: { createdAt: "desc" }, take: 400,
        select: INQUIRY_SNAPSHOT_SELECT,
      }),
      prisma.marketplaceVendor.findMany({
        where: { isActive: true, emailVerified: true },
        orderBy: [{ verified: "desc" }, { rating: "desc" }, { completedShipments: "desc" }],
        select: VENDOR_PUBLIC_SELECT,
      }),
      prisma.marketplaceInquiry.count({ where: { emailVerified: true, status: { not: "DRAFT" } } }),
      prisma.marketplaceInquiry.count({ where: { emailVerified: true, status: { in: ["OPEN", "QUOTED"] } } }),
      prisma.marketplaceInquiry.count({ where: { emailVerified: true, status: "OPEN", quotes: { none: {} } } }),
      prisma.marketplaceVendor.count({ where: { isActive: true, emailVerified: true } }),
      prisma.marketplaceVendor.count({ where: { isActive: true, emailVerified: true, verified: true } }),
      prisma.marketplaceQuote.count(),
      prisma.marketplaceInquiry.count({ where: { emailVerified: true, status: "AWARDED" } }),
      prisma.marketplaceInquiry.count({ where: { emailVerified: true, shipmentStage: "DELIVERED" } }),
      prisma.marketplaceInquiry.findMany({ where: { emailVerified: true }, distinct: ["customerEmail"], select: { customerEmail: true } }),
      prisma.marketplaceQuote.findMany({ where: { status: "ACCEPTED" }, select: { price: true, currency: true } }),
      prisma.marketplaceQuote.findMany({
        orderBy: { createdAt: "desc" }, take: 6,
        include: { vendor: { select: { companyName: true } }, inquiry: { select: { id: true, referenceCode: true } } },
      }),
      prisma.marketplacePlanConfig.findMany({ orderBy: { monthlyPrice: "asc" } }),
    ]);

    const vendors = rawVendors.map(mapVendorRow);
    const vendorById = new Map(vendors.map((v) => [v.id, v]));

    const countrySet = new Set(vendors.map((v) => v.country.toLowerCase()).filter(Boolean));
    const monthBuckets = new Map<string, { rfqs: number; awarded: number; quotes: number }>();
    const nowRef = new Date();
    for (let offset = 11; offset >= 0; offset--) {
      const k = new Date(nowRef.getFullYear(), nowRef.getMonth() - offset, 1).toLocaleString("en-US", { month: "short", year: "2-digit" });
      monthBuckets.set(k, { rfqs: 0, awarded: 0, quotes: 0 });
    }
    const modeCounts = new Map<string, number>();
    const countryCounts = new Map<string, number>();

    for (const inq of rawInquiries) {
      for (const c of [inq.originCountry, inq.destinationCountry]) {
        if (c) {
          countrySet.add(c.toLowerCase());
          countryCounts.set(c, (countryCounts.get(c) ?? 0) + 1);
        }
      }
      const bucket = monthBuckets.get(new Date(inq.createdAt).toLocaleString("en-US", { month: "short", year: "2-digit" }));
      if (bucket) {
        bucket.rfqs += 1;
        if (inq.status === "AWARDED") bucket.awarded += 1;
        bucket.quotes += inq.quotes.length;
      }
      modeCounts.set(inq.serviceMode, (modeCounts.get(inq.serviceMode) ?? 0) + 1);
    }

    const totalModeItems = Math.max(1, rawInquiries.length);
    const analytics: DashboardAnalytics = {
      monthlyTrends: Array.from(monthBuckets.entries()).map(([month, v]) => ({ month, ...v })),
      modeDistribution: Array.from(modeCounts.entries()).sort((a, b) => b[1] - a[1]).slice(0, 6)
        .map(([mode, count]) => ({ mode, label: getServiceModeLabel(mode), count, pct: Math.round((count / totalModeItems) * 100) })),
      countryBreakdown: Array.from(countryCounts.entries()).sort((a, b) => b[1] - a[1]).slice(0, 8)
        .map(([country, count]) => ({ country, count })),
      topProviders: [...vendors].sort((a, b) => b.completedShipments - a.completedShipments || b.rating - a.rating).slice(0, 6)
        .map(({ id, companyName, country, countryCode, rating, completedShipments, quoteCount, verified }) => ({
          id, companyName, country, countryCode, rating, completedShipments, quoteCount: quoteCount ?? 0, verified,
        })),
      recentActivities: rawInquiries.slice(0, 6).map((i) => ({
        id: i.id, referenceCode: i.referenceCode, route: `${i.originCity} → ${i.destinationCity}`,
        status: i.status, serviceMode: i.serviceMode, createdAt: i.createdAt.toISOString(),
      })),
      latestQuotes: latestQuotesRaw.map((q) => ({
        id: q.id, inquiryId: q.inquiry.id, referenceCode: q.inquiry.referenceCode, vendorName: q.vendor.companyName,
        price: q.price, currency: q.currency, status: q.status, createdAt: q.createdAt.toISOString(),
      })),
      recentAwards: rawInquiries.filter((i) => i.status === "AWARDED").slice(0, 5).map((i) => ({
        id: i.id, referenceCode: i.referenceCode, route: `${i.originCity} → ${i.destinationCity}`,
        shipmentStage: i.shipmentStage ?? "AWARDED", createdAt: i.createdAt.toISOString(),
      })),
      pendingActions: rawInquiries.filter((i) => i.status === "QUOTED" || (i.status === "OPEN" && i.quotes.length > 0)).slice(0, 5).map((i) => ({
        id: i.id, referenceCode: i.referenceCode, route: `${i.originCity} → ${i.destinationCity}`,
        quoteCount: i.quotes.length, status: i.status,
      })),
    };

    const plans: MarketplacePlanTier[] = planRows.map((p) => ({
      ...p, tier: (p.tier as SubscriptionTier) || "FREE", features: parseStringArray(p.features),
    }));

    const base: MarketplaceBaseSnapshot = {
      rawInquiries, rawVendors, vendors, vendorById,
      stats: {
        openInquiries, totalInquiries, pendingQuotations, totalVendors, verifiedVendors,
        activeCustomers: distinctCustomers.length, countriesCovered: countrySet.size,
        totalQuotes, activeShipments, completedShipments,
        totalFreightValueUsd: Math.round(acceptedQuotes.reduce((s, q) => s + convertCurrency(q.price, q.currency, "USD"), 0)),
        avgQuotesPerRfq: totalInquiries > 0 ? Number((totalQuotes / totalInquiries).toFixed(1)) : 0,
      },
      analytics, plans,
      expiresAt: Date.now() + MARKETPLACE_CACHE_TTL_MS,
    };
    if (marketplaceCacheGen === genAtStart) {
      snapshotBaseCache = base;
    }
    return base;
  })().finally(() => {
    if (marketplaceCacheGen === genAtStart) {
      snapshotBaseInflight = null;
    }
  });

  return snapshotBaseInflight;
}

export async function getMarketplaceSnapshot(opts?: {
  ownedTokens?: Record<number, string>; sessionUserId?: number | null; sessionOrgId?: number | null;
  sessionEmail?: string | null; vendorCookieId?: number | null;
}): Promise<MarketplaceSnapshot> {
  try {
    const { rawInquiries, rawVendors, vendors, vendorById, stats, analytics, plans } = await loadMarketplaceBaseSnapshot();

    const normalizedEmail = opts?.sessionEmail?.trim().toLowerCase() ?? "";
    const matchedRaw =
      (opts?.sessionOrgId ? rawVendors.find((rv) => rv.organizationId === opts.sessionOrgId) : undefined) ??
      (opts?.sessionUserId ? rawVendors.find((rv) => rv.userId === opts.sessionUserId) : undefined) ??
      (normalizedEmail ? rawVendors.find((rv) => rv.contactEmail.toLowerCase() === normalizedEmail) : undefined) ??
      (opts?.vendorCookieId ? rawVendors.find((rv) => rv.id === opts.vendorCookieId) : undefined);
    const currentVendor = matchedRaw ? vendorById.get(matchedRaw.id) ?? null : null;
    const ownedTokens = opts?.ownedTokens ?? {};
    const sessionUserId = opts?.sessionUserId ?? null;

    const inquiries: PublicInquiry[] = rawInquiries.map((inq) => {
      const canManage =
        (sessionUserId !== null && inq.customerUserId === sessionUserId) ||
        (Boolean(normalizedEmail) && inq.customerEmail.toLowerCase() === normalizedEmail) ||
        (Boolean(ownedTokens[inq.id]) && ownedTokens[inq.id] === inq.accessToken);
      const winningQuote = inq.quotes.find((q) => q.status === "ACCEPTED" || q.id === inq.awardedQuoteId);
      const isWinningVendor = Boolean(currentVendor && winningQuote && winningQuote.vendorId === currentVendor.id);

      const quotes: PublicQuote[] = inq.quotes.map((q) => ({
        id: q.id, inquiryId: q.inquiryId, vendorId: q.vendorId, price: q.price, currency: q.currency,
        transitDaysMin: q.transitDaysMin, transitDaysMax: q.transitDaysMax, validUntil: q.validUntil,
        serviceIncluded: q.serviceIncluded, customsIncluded: q.customsIncluded, insuranceIncluded: q.insuranceIncluded,
        notes: q.notes, status: q.status, isPriority: Boolean(q.isPriority), commissionPct: q.commissionPct ?? 0,
        counterPrice: q.counterPrice ?? null, counterNote: q.counterNote ?? null,
        negotiationStatus: q.negotiationStatus ?? "NONE",
        revisedAt: q.revisedAt ? q.revisedAt.toISOString() : null, createdAt: q.createdAt.toISOString(),
        vendor: {
          id: q.vendor.id, companyName: q.vendor.companyName, providerType: q.vendor.providerType,
          country: q.vendor.country, countryCode: q.vendor.countryCode, city: q.vendor.city,
          verified: q.vendor.verified, rating: q.vendor.rating, completedShipments: q.vendor.completedShipments,
        },
        vendorContact:
          q.status === "ACCEPTED" && (canManage || (currentVendor !== null && q.vendorId === currentVendor.id))
            ? { email: q.vendor.contactEmail, phone: q.vendor.contactPhone, website: q.vendor.website }
            : null,
      }));

      const messages: PublicMarketplaceMessage[] = inq.messages.map((m) => ({
        id: m.id, inquiryId: m.inquiryId, senderType: m.senderType === "CUSTOMER" ? "CUSTOMER" : "VENDOR",
        senderName: m.senderName, vendorId: m.vendorId, quoteId: m.quoteId ?? null,
        shipmentRef: m.shipmentRef ?? inq.trackingReference ?? null, message: m.message,
        attachments: parseAttachments(m.attachments), isRead: Boolean(m.isRead),
        readAt: m.readAt ? m.readAt.toISOString() : null, createdAt: m.createdAt.toISOString(),
      }));

      return {
        id: inq.id, referenceCode: inq.referenceCode, customerType: inq.customerType,
        customerSegment: inq.customerSegment ?? (inq.customerType === "B2C" ? "INDIVIDUAL_B2C" : "B2B_ENTERPRISE"),
        customerName: inq.customerName, companyName: inq.companyName, serviceMode: inq.serviceMode, cargoType: inq.cargoType,
        originCountry: inq.originCountry, originCity: inq.originCity, originPostalCode: inq.originPostalCode ?? null,
        destinationCountry: inq.destinationCountry, destinationCity: inq.destinationCity, destinationPostalCode: inq.destinationPostalCode ?? null,
        pickupRequired: inq.pickupRequired ?? true, deliveryRequired: inq.deliveryRequired ?? true,
        weightKg: inq.weightKg, lengthCm: inq.lengthCm ?? null, widthCm: inq.widthCm ?? null, heightCm: inq.heightCm ?? null,
        chargeableWeightKg: inq.chargeableWeightKg ?? null, volumeCbm: inq.volumeCbm, pieces: inq.pieces,
        incoterm: inq.incoterm, targetDate: inq.targetDate, preferredDeliveryTime: inq.preferredDeliveryTime ?? null,
        expiresAt: inq.expiresAt ?? null, visibility: inq.visibility ?? "PUBLIC",
        invitedVendorEmails: parseStringArray(inq.invitedVendorEmails),
        insuranceRequired: inq.insuranceRequired ?? false, customsRequired: inq.customsRequired ?? false,
        specialHandling: inq.specialHandling ?? null, attachments: parseAttachments(inq.attachments),
        budgetMax: inq.budgetMax, currency: inq.currency, notes: inq.notes, status: inq.status,
        isFeatured: Boolean(inq.isFeatured), awardedQuoteId: inq.awardedQuoteId,
        shipmentStage: inq.shipmentStage ?? (inq.status === "AWARDED" ? "AWARDED" : inq.status),
        trackingReference: inq.trackingReference ?? null, journeyEvents: parseJourneyEvents(inq.journeyEvents),
        viewCount: Math.max(Number(inq.viewCount ?? 0), quotes.length), createdAt: inq.createdAt.toISOString(),
        accountSource: inq.customerUserId ? "SAAS" : "GUEST", canManage,
        customerContact: canManage || isWinningVendor ? { email: inq.customerEmail, phone: inq.customerPhone } : null,
        quotes, messages,
      };
    });

    return {
      stats,
      analytics,
      plans,
      inquiries: inquiries.filter((inq) => (inq.status !== "DRAFT" || inq.canManage) && (inq.visibility !== "PRIVATE" || inq.canManage || currentVendor?.verified)),
      vendors,
      currentVendor,
    };
  } catch (err) {
    console.error("Marketplace snapshot fallback:", err);
    return { stats: { ...EMPTY_STATS }, inquiries: [], vendors: [], currentVendor: null };
  }
}

export async function queryPaginatedVendors(opts: {
  page?: number; pageSize?: number; q?: string; providerType?: string; region?: string; country?: string;
}): Promise<PaginatedResult<PublicVendor>> {
  const pageSize = Math.min(50, Math.max(1, opts.pageSize ?? 12));
  const requestedPage = Math.max(1, opts.page ?? 1);
  const q = (opts.q ?? "").trim();
  const providerType = opts.providerType || "ALL";
  const region = opts.region || "ALL";
  const country = opts.country || "ALL";
  const cacheKey = `${requestedPage}:${pageSize}:${providerType}:${region}:${country}:${q.toLowerCase()}`;

  const cached = vendorListCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  const genAtStart = marketplaceCacheGen;
  await ensureMarketplaceReady();

  const where = {
    isActive: true, emailVerified: true,
    ...(providerType !== "ALL" ? { providerType } : {}),
    ...(country !== "ALL" ? { country } : {}),
    ...(q ? { OR: [{ companyName: { contains: q } }, { city: { contains: q } }, { country: { contains: q } }, { description: { contains: q } }] } : {}),
  };

  let total: number;
  let totalPages: number;
  let page: number;
  let rows: RawVendorWithCount[];

  if (requestedPage === 1) {
    [total, rows] = await Promise.all([
      prisma.marketplaceVendor.count({ where }),
      prisma.marketplaceVendor.findMany({
        where, orderBy: [{ verified: "desc" }, { rating: "desc" }, { completedShipments: "desc" }],
        skip: 0, take: pageSize, select: VENDOR_PUBLIC_SELECT,
      }),
    ]);
    totalPages = Math.max(1, Math.ceil(total / pageSize));
    page = 1;
  } else {
    total = await prisma.marketplaceVendor.count({ where });
    totalPages = Math.max(1, Math.ceil(total / pageSize));
    page = Math.min(requestedPage, totalPages);
    rows = await prisma.marketplaceVendor.findMany({
      where, orderBy: [{ verified: "desc" }, { rating: "desc" }, { completedShipments: "desc" }],
      skip: (page - 1) * pageSize, take: pageSize, select: VENDOR_PUBLIC_SELECT,
    });
  }

  let items = rows.map(mapVendorRow);
  if (region !== "ALL") {
    items = items.filter((v) => v.regionsServed.includes(region) || v.regionsServed.includes("Global"));
  }
  const result: PaginatedResult<PublicVendor> = { items, total, page, pageSize, totalPages };
  if (marketplaceCacheGen === genAtStart) {
    if (vendorListCache.size > 200) vendorListCache.clear();
    vendorListCache.set(cacheKey, { data: result, expiresAt: Date.now() + MARKETPLACE_CACHE_TTL_MS });
  }
  return result;
}
