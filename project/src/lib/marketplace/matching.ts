import { MARKETPLACE_COUNTRIES, type PublicInquiry, type PublicVendor } from "./types";

type MatchedProviderResult = {
  vendor: PublicVendor;
  score: number;
  matchReasons: string[];
  isInvited: boolean;
};

function resolveRegionForCountry(countryName: string): string | null {
  const lower = countryName.trim().toLowerCase();
  return (
    MARKETPLACE_COUNTRIES.find(
      (c) => c.name.toLowerCase() === lower || c.code.toLowerCase() === lower
    )?.region ?? null
  );
}

/**
 * Intelligent RFQ Matching Engine:
 * Scores and ranks providers by shipping mode, lane/region coverage,
 * verification, performance, cargo capability, preferences, and invitations.
 */
export function matchProvidersForInquiry(
  inquiry: Pick<
    PublicInquiry,
    | "originCountry"
    | "destinationCountry"
    | "serviceMode"
    | "cargoType"
    | "customsRequired"
    | "insuranceRequired"
    | "budgetMax"
    | "preferredDeliveryTime"
  >,
  vendors: PublicVendor[],
  invitedEmails: string[] = []
): MatchedProviderResult[] {
  const originLower = inquiry.originCountry.trim().toLowerCase();
  const destLower = inquiry.destinationCountry.trim().toLowerCase();
  const originRegion = resolveRegionForCountry(inquiry.originCountry);
  const destRegion = resolveRegionForCountry(inquiry.destinationCountry);
  const cargoLower = inquiry.cargoType.trim().toLowerCase();
  const invitedSet = new Set(invitedEmails.map((e) => e.trim().toLowerCase()));
  const wantsExpress = Boolean(
    inquiry.preferredDeliveryTime && /express|1|2|3/i.test(inquiry.preferredDeliveryTime)
  );

  const results: MatchedProviderResult[] = [];

  for (const vendor of vendors) {
    let score = 0;
    const reasons: string[] = [];
    const add = (pts: number, reason?: string) => {
      score += pts;
      if (reason) reasons.push(reason);
    };

    const isInvited = invitedSet.has(vendor.contactEmail.trim().toLowerCase());
    if (isInvited) add(20, "Customer Invited");
    if (vendor.serviceModes.includes(inquiry.serviceMode)) add(30, "Exact Shipping Mode");

    // Origin & Destination / Operating Country Coverage (25 pts)
    const opCountries = vendor.operatingCountries.map((c) => c.toLowerCase());
    const vendorCountry = vendor.country.toLowerCase();
    const coversOrigin = vendorCountry === originLower || opCountries.includes(originLower);
    const coversDest = vendorCountry === destLower || opCountries.includes(destLower);
    const coversGlobal = vendor.regionsServed.includes("Global");
    const coversOriginRegion = coversGlobal || (originRegion ? vendor.regionsServed.includes(originRegion) : false);
    const coversDestRegion = coversGlobal || (destRegion ? vendor.regionsServed.includes(destRegion) : false);

    if (coversOrigin && coversDest) add(25, "Direct Origin & Dest Coverage");
    else if (coversOrigin || coversDest) add(16, coversOrigin ? "Origin Hub Coverage" : "Destination Hub Coverage");
    else if (coversOriginRegion && coversDestRegion) add(12, "Regional Corridor Match");

    if (vendor.verified) add(10, "Verified Partner");

    // Historical Performance (15 pts)
    if (vendor.rating >= 4.7) add(5, `Top Rated (${vendor.rating.toFixed(1)}★)`);
    else if (vendor.rating >= 4.3) add(3);

    if (vendor.completedShipments >= 500) add(5);
    else if (vendor.completedShipments >= 50) add(3);

    if (vendor.responseRatePct >= 90 && vendor.avgResponseHours <= 4) {
      add(5, `Fast Response (~${vendor.avgResponseHours}h)`);
    }

    // Cargo Category & Capability Alignment (10 pts)
    const descLower = vendor.description.toLowerCase();
    const capabilityMatch =
      (cargoLower.includes("pharma") && descLower.includes("pharma")) ||
      (cargoLower.includes("ecommerce") && descLower.includes("ecommerce")) ||
      (cargoLower.includes("electronics") && descLower.includes("electronics")) ||
      (inquiry.customsRequired && descLower.includes("customs")) ||
      (inquiry.insuranceRequired && descLower.includes("insur"));

    if (capabilityMatch) add(10, "Capability & Cargo Match");
    else if (inquiry.customsRequired && vendor.providerType === "CUSTOMS_BROKER") {
      add(10, "Customs Specialist");
    }

    // Customer Preference Alignment (10 pts)
    if (wantsExpress && (/1|2|3/.test(vendor.typicalDeliveryDays) || vendor.priceRangeTier === "PREMIUM")) {
      add(5, "Express SLA Match");
    }
    if (vendor.isFeatured) add(5);

    const clampedScore = Math.min(100, Math.round(score));
    if (clampedScore >= 25 || isInvited) {
      results.push({ vendor, score: clampedScore, matchReasons: reasons.slice(0, 4), isInvited });
    }
  }

  return results.sort((a, b) =>
    a.isInvited !== b.isInvited
      ? a.isInvited ? -1 : 1
      : b.score - a.score || b.vendor.rating - a.vendor.rating
  );
}

export function buildWhatsAppRfqUrl(
  phone: string | null | undefined,
  referenceCode: string,
  route: string,
  marketplaceUrl: string
): string | null {
  const digits = (phone || "").replace(/[^\d]/g, "");
  if (!digits) return null;
  const text = encodeURIComponent(
    `Hello! New shipping inquiry ${referenceCode} (${route}) matches your logistics profile on PSS Global Marketplace. Submit your quote here: ${marketplaceUrl}`
  );
  return `https://wa.me/${digits}?text=${text}`;
}
