import { prisma } from "@/lib/prisma";

export type CustomerReview = {
  id: string;
  name: string;
  role: string;
  company: string;
  city: string;
  country: string;
  countryCode: string;
  rating: number;
  serviceUsed: string;
  comment: string;
  createdAt: string;
};

export type ReviewSummary = {
  averageRating: number;
  totalCount: number;
  countriesCount: number;
  breakdown: Record<1 | 2 | 3 | 4 | 5, number>;
};

export const REVIEWS_SETTING_KEY = "landing_customer_reviews";

type SeedTuple = [string, string, string, string, string, string, string, number, string, string, string];

const RAW_SEED_REVIEWS: SeedTuple[] = [
  ["seed-pk-1", "Tariq Mahmood", "Operations Director", "SwiftLine Express", "Lahore", "Pakistan", "PK", 5, "Multi-Branch ERP", "We moved three branches off Excel rate sheets in one weekend. Remote-area surcharges and customer ledgers now balance automatically every evening without manual checking.", "2026-10-12T09:30:00.000Z"],
  ["seed-ae-2", "Amina Al-Mansoori", "Air Freight Coordinator", "GulfLink Cargo", "Dubai", "UAE", "AE", 5, "Public Tracking", "Our B2B clients across the GCC used to call the desk every afternoon for status updates. Since sharing PSS branded tracking links, support calls dropped by more than half.", "2026-10-18T14:15:00.000Z"],
  ["seed-gb-3", "Oliver Bennett", "Founder", "Northgate Parcel Co.", "Manchester", "United Kingdom", "GB", 5, "Rate Cards & Zones", "Comparing DHL, FedEx, and UPS country zones with volumetric weight takes seconds now. Front-desk booking speed is noticeably faster during peak retail weeks.", "2026-10-22T11:05:00.000Z"],
  ["seed-ng-4", "Nadia Okafor", "Logistics Manager", "MetroBridge Couriers", "Lagos", "Nigeria", "NG", 4, "Multi-Branch ERP", "New dispatchers picked up the booking flow in a single afternoon. Having separate invoice prefixes for our Lagos and Abuja desks keeps audits super clean.", "2026-10-25T16:40:00.000Z"],
  ["seed-ca-5", "Marcus Vance", "Fulfillment Lead", "MapleRoute Logistics", "Toronto", "Canada", "CA", 5, "Double-Entry Accounting", "Most courier tools stop at the shipping label. PSS ties every waybill directly into accounts receivable and vendor bills, which saved our bookkeeper hours each week.", "2026-10-29T18:20:00.000Z"],
  ["seed-my-6", "Siti Nurhaliza Rahman", "General Manager", "Klang Valley Express", "Kuala Lumpur", "Malaysia", "MY", 5, "Remote Area Check", "The built-in remote area postal check saved us from eating surprise DHL surcharges on rural East Malaysia deliveries. It catches out-of-delivery zones before quoting.", "2026-11-02T08:10:00.000Z"],
  ["seed-de-7", "Lukas Weber", "Export Supervisor", "RheinCargo GmbH", "Frankfurt", "Germany", "DE", 4, "Air & Sea Cargo", "Reliable day-to-day dispatch workflow and clear PDF waybills. Recipients appreciate the mobile-friendly tracking timeline from pickup through customs release.", "2026-11-04T13:50:00.000Z"],
  ["seed-es-8", "Sofia Morales", "Operations Lead", "Iberia Parcel Hub", "Madrid", "Spain", "ES", 5, "Analytics", "Country-by-country revenue analytics showed us which corridors actually earn margin after carrier fuel adjustments. We adjusted two rate tiers the very same week.", "2026-11-07T10:25:00.000Z"],
  ["seed-us-9", "David Kowalski", "VP of Operations", "Atlantic Gate Freight", "Chicago", "United States", "US", 5, "Performance", "Even with 400+ daily bookings open across tabs, invoice lookup and ledger filters respond almost instantly. Zero lag during our end-of-day manifest close.", "2026-11-10T15:10:00.000Z"],
  ["seed-sa-10", "Faisal Al-Harbi", "Managing Partner", "RedSea Express", "Jeddah", "Saudi Arabia", "SA", 5, "Support Team", "Their onboarding team helped import our custom GCC rate tables over WhatsApp in less than an hour. Every follow-up question has been answered the same day.", "2026-11-12T12:00:00.000Z"],
  ["seed-sg-11", "Mei Lin Tan", "Compliance & Finance Head", "HarborPeak Forwarding", "Singapore", "Singapore", "SG", 5, "Security", "Role-based permissions and instant session revocation give us real peace of mind when seasonal dispatch contractors log in from satellite offices.", "2026-11-14T07:45:00.000Z"],
  ["seed-au-12", "Liam O'Connor", "Director", "Southern Cross Couriers", "Melbourne", "Australia", "AU", 4, "Remote Area Check", "Regional Australian postcodes used to trigger manual quote callbacks. Now our team flags remote zones upfront and bills accurately on the first invoice.", "2026-11-16T06:20:00.000Z"],
  ["seed-tr-13", "Emre Yilmaz", "Cross-Border Manager", "Bosphorus Air Cargo", "Istanbul", "Turkey", "TR", 5, "Air & Sea Cargo", "Managing consolidated air shipments to Europe and Gulf hubs from one screen is clean and intuitive. Our dispatchers love the quick barcode waybill printouts.", "2026-11-18T11:30:00.000Z"],
  ["seed-za-14", "Thabo Mokoena", "Branch Supervisor", "Gauteng Rapid Parcel", "Johannesburg", "South Africa", "ZA", 5, "Performance", "Lightweight enough to run smoothly even on modest branch laptops and mobile hotspots. Creating receipts and downloading PDF invoices never stalls.", "2026-11-20T14:55:00.000Z"],
  ["seed-nl-15", "Hendrik Van Der Berg", "Freight Controller", "Rotterdam Port Express", "Rotterdam", "Netherlands", "NL", 4, "Analytics", "Profitability by destination country and carrier breakdown helps our sales team price B2B contracts confidently. Would love even more CSV export presets later.", "2026-11-22T09:15:00.000Z"],
  ["seed-ke-16", "Grace Wanjiku", "Customer Care Lead", "Savannah Cargo Link", "Nairobi", "Kenya", "KE", 5, "Support Team", "Whenever we needed guidance adjusting volumetric divisors for a new carrier contract, the PSS support team walked us through step by step without ticket delays.", "2026-11-24T13:05:00.000Z"],
  ["seed-qa-17", "Hassan Al-Thani", "Finance Officer", "Doha Freight Solutions", "Doha", "Qatar", "QA", 5, "Security", "Clean tenant isolation, audit trail logs, and strict role controls keep our accounting records protected while branch clerks only see what they need to book.", "2026-11-26T17:40:00.000Z"],
  ["seed-pk-18", "Zainab Qureshi", "E-Commerce Shipper", "Karachi Craft Exports", "Karachi", "Pakistan", "PK", 3, "Public Tracking", "Tracking updates and PDF invoices are very clear for our overseas buyers. Took us a day to tune our custom CSV headers during initial import, then everything ran smoothly.", "2026-11-28T10:00:00.000Z"],
];

export const SEED_REVIEWS: CustomerReview[] = RAW_SEED_REVIEWS.map(
  ([id, name, role, company, city, country, countryCode, rating, serviceUsed, comment, createdAt]) => ({
    id, name, role, company, city, country, countryCode, rating, serviceUsed, comment, createdAt,
  })
);

export function computeReviewSummary(reviews: CustomerReview[]): ReviewSummary {
  const breakdown: Record<1 | 2 | 3 | 4 | 5, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  let sum = 0;
  const countries = new Set<string>();

  for (const r of reviews) {
    const clamped = Math.min(5, Math.max(1, Math.round(r.rating))) as 1 | 2 | 3 | 4 | 5;
    breakdown[clamped] += 1;
    sum += clamped;
    if (r.country?.trim()) countries.add(r.country.trim().toLowerCase());
  }

  const totalCount = reviews.length;
  return {
    averageRating: totalCount > 0 ? Number((sum / totalCount).toFixed(1)) : 0,
    totalCount,
    countriesCount: countries.size,
    breakdown,
  };
}

export function parseStoredReviews(raw: string | null | undefined): CustomerReview[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is CustomerReview =>
        Boolean(item) &&
        typeof item.id === "string" &&
        typeof item.name === "string" &&
        typeof item.country === "string" &&
        typeof item.comment === "string" &&
        typeof item.rating === "number"
    );
  } catch {
    return [];
  }
}

export async function getLandingReviews(): Promise<{
  reviews: CustomerReview[];
  summary: ReviewSummary;
}> {
  let stored: CustomerReview[] = [];
  try {
    const row = await prisma.appSetting.findUnique({ where: { key: REVIEWS_SETTING_KEY } });
    stored = parseStoredReviews(row?.value);
  } catch {
    stored = [];
  }
  const reviews = [...stored, ...SEED_REVIEWS];
  return { reviews, summary: computeReviewSummary(reviews) };
}
