import { describe, expect, it } from "vitest";
import { ORIGINAL_VENDORS } from "@/lib/marketplace/bot";
import {
  buildFreightnetInquiries,
  buildFreightnetVendors,
} from "@/lib/marketplace/freightnetSeed";
import {
  buildCoreSeedData,
  isInquiryOwner,
  parseOwnedRfqCookie,
} from "@/lib/marketplace/store";
import {
  buildWhatsAppRfqUrl,
  matchProvidersForInquiry,
} from "@/lib/marketplace/matching";
import {
  convertCurrency,
  formatMoney,
  getDefaultUsdRates,
} from "@/lib/marketplace/currency";
import {
  formatIntlDateTime,
  getCountryBusinessProfile,
  GLOBAL_TIMEZONES,
} from "@/lib/marketplace/international";
import {
  getMarketplaceDirection,
  getMarketplaceTranslations,
  MARKETPLACE_LANGUAGES,
} from "@/lib/marketplace/i18n";
import {
  getCustomerSegmentLabel,
  getListingDayInfo,
  getProviderTypeLabel,
  getServiceModeLabel,
  getShipmentStageLabel,
  SUPPORTED_CURRENCIES,
  type PublicVendor,
} from "@/lib/marketplace/types";

function makeVendor(overrides: Partial<PublicVendor> = {}): PublicVendor {
  return {
    id: 1,
    organizationId: null,
    accountSource: "GUEST",
    companyName: "Alpha Freight",
    providerType: "FREIGHT_FORWARDER",
    country: "Pakistan",
    countryCode: "PK",
    city: "Lahore",
    headquarters: "Lahore, Pakistan",
    operatingCountries: ["Pakistan", "United Kingdom"],
    serviceModes: ["AIR_FREIGHT", "COURIER_PARCEL"],
    regionsServed: ["South Asia", "Europe"],
    website: "https://alpha.example.com",
    logoUrl: null,
    contactEmail: "alpha@example.com",
    contactPhone: "+92 300 1234567",
    registrationNumber: "PK-001",
    yearsInOperation: 10,
    responseRatePct: 96,
    avgResponseHours: 2,
    serviceAvailability: "24/7",
    priceRangeTier: "MID_MARKET",
    typicalDeliveryDays: "2-4 Days",
    reviews: [],
    description: "Reliable air cargo, customs clearance, and pharma cold-chain logistics.",
    verified: true,
    rating: 4.9,
    completedShipments: 850,
    subscriptionTier: "PRO",
    billingCycle: "MONTHLY",
    isFeatured: false,
    leadCredits: 0,
    ...overrides,
  };
}

describe("marketplace seed builders", () => {
  it("builds all core seed vendors, inquiries, quotes, plans, and tax rules intact", () => {
    const { vendors, inquiries, plans, taxRules } = buildCoreSeedData();

    expect(vendors).toHaveLength(8);
    expect(new Set(vendors.map((v) => v.companyName)).size).toBe(8);
    expect(new Set(vendors.map((v) => v.contactEmail)).size).toBe(8);
    expect(vendors[0].companyName).toBe("Proxima Global Air & Courier");

    expect(inquiries).toHaveLength(6);
    const totalQuotes = inquiries.reduce((sum, row) => sum + row[20].length, 0);
    expect(totalQuotes).toBe(10);
    for (const row of inquiries) {
      for (const q of row[20]) {
        expect(q[0]).toBeGreaterThanOrEqual(0);
        expect(q[0]).toBeLessThan(vendors.length);
      }
    }

    expect(plans.map((p) => p.tier)).toEqual(["FREE", "PRO", "ENTERPRISE"]);
    expect(taxRules.map((t) => t.countryCode)).toEqual([
      "PK", "AE", "SA", "GB", "DE", "US", "GLOBAL",
    ]);
  });

  it("preserves all 13 ORIGINAL_VENDORS (5 Pakistan + 8 Global) with complete contact fields", () => {
    expect(ORIGINAL_VENDORS).toHaveLength(13);
    const pkVendors = ORIGINAL_VENDORS.filter((v) => v.countryCode === "PK");
    expect(pkVendors).toHaveLength(5);
    expect(new Set(ORIGINAL_VENDORS.map((v) => v.companyName)).size).toBe(13);
    for (const v of ORIGINAL_VENDORS) {
      expect(v.verified).toBe(true);
      expect(v.contactEmail).toContain("@");
      expect(v.serviceModes.length).toBeGreaterThan(0);
      expect(v.regionsServed.length).toBeGreaterThan(0);
      expect(v.rating).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("generates 230 unique Freightnet vendors and 240 inquiries with 60% PK / 40% Global split", () => {
    const vendors = buildFreightnetVendors();
    expect(vendors).toHaveLength(230);
    expect(new Set(vendors.map((v) => v.companyName.toLowerCase())).size).toBe(230);
    expect(new Set(vendors.map((v) => v.countryCode)).size).toBe(23);
    expect(vendors.filter((v) => v.isFeatured)).toHaveLength(12);

    // Skips pre-existing names
    const skipFirst = buildFreightnetVendors(new Set([vendors[0].companyName.toLowerCase()]), 10);
    expect(skipFirst).toHaveLength(10);
    expect(skipFirst.some((v) => v.companyName === vendors[0].companyName)).toBe(false);

    const inquiries = buildFreightnetInquiries();
    expect(inquiries).toHaveLength(240);
    expect(inquiries[0].referenceCode).toBe("RFQ-FN-1001");
    expect(inquiries[239].referenceCode).toBe("RFQ-FN-1240");
    expect(inquiries.filter((i) => i.originCountry === "Pakistan")).toHaveLength(144);
    expect(inquiries.filter((i) => i.originCountry !== "Pakistan")).toHaveLength(96);
    for (const inq of inquiries) {
      expect(inq.weightKg).toBeGreaterThan(0);
      expect(inq.pieces).toBeGreaterThan(0);
      expect(inq.budgetMax).toBeGreaterThan(0);
    }
  });
});

describe("marketplace vendor matching & WhatsApp URL", () => {
  const baseInquiry = {
    originCountry: "Pakistan",
    destinationCountry: "United Kingdom",
    serviceMode: "AIR_FREIGHT",
    cargoType: "Healthcare & Pharma",
    customsRequired: true,
    insuranceRequired: false,
    budgetMax: 2500,
    preferredDeliveryTime: "Express 2 days",
  };

  it("ranks direct-corridor verified express providers highest and clamps score to 100", () => {
    const top = makeVendor({ id: 1, isFeatured: true });
    const regional = makeVendor({
      id: 2,
      companyName: "Regional Carrier",
      country: "Germany",
      operatingCountries: ["Germany"],
      regionsServed: ["South Asia", "Europe"],
      verified: false,
      rating: 4.4,
      completedShipments: 60,
      responseRatePct: 80,
      description: "General freight",
      typicalDeliveryDays: "7-10 Days",
    });
    const weak = makeVendor({
      id: 3,
      companyName: "Unmatched Sea Line",
      serviceModes: ["SEA_FCL"],
      country: "Brazil",
      operatingCountries: ["Brazil"],
      regionsServed: ["Latin America"],
      verified: false,
      rating: 4.0,
      completedShipments: 10,
      responseRatePct: 70,
      description: "Ocean bulk",
      typicalDeliveryDays: "25 Days",
    });

    const ranked = matchProvidersForInquiry(baseInquiry, [weak, regional, top]);
    expect(ranked.map((r) => r.vendor.id)).toEqual([1, 2]);
    expect(ranked[0].score).toBe(100);
    expect(ranked[0].matchReasons).toContain("Exact Shipping Mode");
    expect(ranked[0].matchReasons).toContain("Direct Origin & Dest Coverage");
    expect(ranked[1].matchReasons).toContain("Regional Corridor Match");
  });

  it("always prioritizes invited providers even when their base match score is low", () => {
    const top = makeVendor({ id: 1, contactEmail: "top@example.com" });
    const invited = makeVendor({
      id: 2,
      contactEmail: "invited@example.com",
      serviceModes: ["SEA_FCL"],
      country: "Brazil",
      operatingCountries: ["Brazil"],
      regionsServed: ["Latin America"],
      verified: false,
      rating: 4.0,
      completedShipments: 5,
      responseRatePct: 60,
      description: "Bulk ocean",
      typicalDeliveryDays: "20 Days",
    });

    const ranked = matchProvidersForInquiry(baseInquiry, [top, invited], ["INVITED@example.com"]);
    expect(ranked[0].vendor.id).toBe(2);
    expect(ranked[0].isInvited).toBe(true);
    expect(ranked[0].matchReasons).toContain("Customer Invited");
  });

  it("awards Customs Specialist bonus for CUSTOMS_BROKER when customs is required", () => {
    const broker = makeVendor({
      id: 9,
      providerType: "CUSTOMS_BROKER",
      description: "Licensed import/export clearance brokerage",
      serviceModes: ["AIR_FREIGHT"],
      verified: false,
      rating: 4.1,
      completedShipments: 10,
      responseRatePct: 75,
    });
    const res = matchProvidersForInquiry(
      { ...baseInquiry, cargoType: "General Cargo", preferredDeliveryTime: null },
      [broker]
    );
    expect(res).toHaveLength(1);
    expect(res[0].matchReasons).toContain("Customs Specialist");
  });

  it("builds sanitized WhatsApp RFQ links and returns null for empty numbers", () => {
    expect(buildWhatsAppRfqUrl(null, "RFQ-1", "LHE → LHR", "https://psswwe.com")).toBeNull();
    expect(buildWhatsAppRfqUrl("---", "RFQ-1", "LHE → LHR", "https://psswwe.com")).toBeNull();
    const url = buildWhatsAppRfqUrl("+92 300-555 0199", "RFQ-2026-1001", "Lahore → London", "https://psswwe.com/marketplace");
    expect(url).toMatch(/^https:\/\/wa\.me\/923005550199\?text=/);
    expect(decodeURIComponent(url!)).toContain("RFQ-2026-1001");
  });
});

describe("marketplace currency, international, i18n & ownership helpers", () => {
  it("converts and formats currencies accurately with fallback and custom rates", () => {
    const rates = getDefaultUsdRates();
    for (const code of SUPPORTED_CURRENCIES) {
      expect(rates[code]).toBeGreaterThan(0);
    }
    rates.USD = 999;
    expect(getDefaultUsdRates().USD).toBe(1); // defensive copy

    expect(convertCurrency(100, "USD", "USD")).toBe(100);
    expect(convertCurrency(100, "USD", "EUR", { USD: 1, EUR: 0.9 })).toBeCloseTo(90, 5);
    expect(convertCurrency(278, "PKR", "USD", { USD: 1, PKR: 278 })).toBeCloseTo(1, 5);

    expect(formatMoney(1250.75, "usd")).toBe("USD 1,251");
    expect(formatMoney(45.5, "eur")).toBe("EUR 45.5");
    expect(formatMoney(500, "pkr", "ur")).toContain("PKR ");
  });

  it("resolves country business profiles, timezones, locales, and labels", () => {
    expect(getCountryBusinessProfile("PK").defaultCurrency).toBe("PKR");
    expect(getCountryBusinessProfile("united arab emirates").dialCode).toBe("+971");
    expect(getCountryBusinessProfile("UnknownLand").countryCode).toBe("GLOBAL");
    expect(GLOBAL_TIMEZONES.some((t) => t.value === "Asia/Karachi")).toBe(true);

    expect(formatIntlDateTime("2026-06-15T12:00:00Z", "en", "UTC")).toContain("2026");

    expect(MARKETPLACE_LANGUAGES).toHaveLength(6);
    expect(getMarketplaceDirection("ar")).toBe("rtl");
    expect(getMarketplaceDirection("ur")).toBe("rtl");
    expect(getMarketplaceDirection("en")).toBe("ltr");
    expect(getMarketplaceTranslations("de").acceptQuote).toBe("Angebot annehmen");

    expect(getProviderTypeLabel("COURIER")).toBe("Courier Company");
    expect(getCustomerSegmentLabel("ECOMMERCE")).toBe("E-Commerce Business");
    expect(getShipmentStageLabel("IN_TRANSIT")).toBe("In International Transit");
    expect(getServiceModeLabel("SEA_FCL")).toBe("Sea Freight FCL");

    expect(getListingDayInfo(new Date().toISOString()).bucket).toBe("today");
    expect(getListingDayInfo("invalid-date")).toEqual({ label: "Recent", bucket: "older" });
  });

  it("parses RFQ ownership cookies and verifies inquiry ownership safely", () => {
    expect(parseOwnedRfqCookie(null)).toEqual({});
    expect(parseOwnedRfqCookie("not-json")).toEqual({});
    expect(parseOwnedRfqCookie(JSON.stringify({ "12": "tokA", "0": "bad", "-3": "bad", x: "bad", "15": "" }))).toEqual({
      12: "tokA",
    });

    const inquiry = { id: 12, customerUserId: 7, customerEmail: "buyer@corp.com", accessToken: "secret123" };
    expect(isInquiryOwner(inquiry, { session: { userId: 7, email: "other@x.com" }, ownedRfqTokens: {} })).toBe(true);
    expect(isInquiryOwner(inquiry, { session: { userId: 9, email: "BUYER@CORP.COM" }, ownedRfqTokens: {} })).toBe(true);
    expect(isInquiryOwner(inquiry, { session: null, ownedRfqTokens: { 12: "secret123" } })).toBe(true);
    expect(isInquiryOwner(inquiry, { session: null, ownedRfqTokens: {} }, "secret123")).toBe(true);
    expect(isInquiryOwner(inquiry, { session: null, ownedRfqTokens: { 12: "wrong" } })).toBe(false);
  });
});
