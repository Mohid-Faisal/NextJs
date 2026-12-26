import crypto from "node:crypto";
import { prisma } from "@/lib/prisma";

const BOT_ENABLED_KEY = "marketplace_bot_enabled";
const BOT_LAST_RUN_KEY = "marketplace_bot_last_run";
const BOT_TOTAL_CREATED_KEY = "marketplace_bot_total_created";
const ORIGINAL_SEED_KEY = "marketplace_original_seed_v1";
const ORIGINAL_CONTACTS_SYNC_KEY = "marketplace_original_contacts_v1";

const genRefCode = () => `RFQ-${new Date().getFullYear()}-${crypto.randomInt(1000, 9999)}`;
const genToken = () => crypto.randomBytes(16).toString("hex");
const futureDate = (daysAhead: number) => new Date(Date.now() + daysAhead * 86_400_000).toISOString().slice(0, 10);

type OriginalVendorRow = [
  string, string, string, string, string, string[], string[], string, string, string,
  string, string[], string, number, number, number, string, string, string, string, number, number,
];

const ORIGINAL_VENDOR_ROWS: readonly OriginalVendorRow[] = [
  ["TCS Express & Logistics", "COURIER", "Pakistan", "PK", "Karachi", ["COURIER_PARCEL", "AIR_FREIGHT", "DOOR_TO_DOOR", "ECOMMERCE_FULFILMENT"], ["South Asia", "Middle East & GCC", "Europe", "North America", "Global"], "customercare@tcs.com.pk", "+92 21 111 123 456", "https://tcsexpress.com", "Jinnah International Airport Cargo Complex, Karachi", ["Pakistan", "UAE", "United Kingdom", "United States", "Saudi Arabia"], "SECP-PK-00101", 41, 98, 1.5, "24/7 Global Desk", "MID_MARKET", "2-4 Days", "Pakistan's flagship express courier and international air freight carrier with nationwide pickup hubs and direct UK, UAE, US, and GCC customs-cleared lanes.", 4.9, 4250],
  ["Leopards Courier Services", "COURIER", "Pakistan", "PK", "Karachi", ["COURIER_PARCEL", "ROAD_FREIGHT", "WAREHOUSING", "ECOMMERCE_FULFILMENT"], ["South Asia", "Middle East & GCC", "Europe"], "customerservice@leopardscourier.com", "+92 345 5367273", "https://leopardscourier.com", "Shahrah-e-Faisal Logistics Hub, Karachi", ["Pakistan", "UAE", "United Kingdom", "Saudi Arabia"], "SECP-PK-00102", 40, 96, 2.0, "Mon-Sat 24h Operations", "BUDGET", "2-5 Days", "Over 1,500 domestic and export touchpoints across Pakistan offering COD e-commerce fulfilment, overland trucking, and international express parcel delivery.", 4.8, 3680],
  ["M&P Express Logistics", "LOGISTICS_3PL", "Pakistan", "PK", "Karachi", ["COURIER_PARCEL", "ROAD_FREIGHT", "WAREHOUSING", "DOOR_TO_DOOR"], ["South Asia", "Middle East & GCC", "Asia-Pacific"], "contact@mulphilog.com", "+92 21 111 202 202", "https://mulphilog.com", "Korangi Industrial Area, Karachi", ["Pakistan", "UAE", "China", "Malaysia"], "SECP-PK-00103", 38, 95, 2.2, "24/7 Dispatch", "MID_MARKET", "3-5 Days", "Integrated 3PL warehousing, cold-chain distribution, and international express logistics connecting Karachi, Lahore, and Islamabad with GCC & APAC hubs.", 4.7, 2940],
  ["Trax Logistics Pakistan", "COURIER", "Pakistan", "PK", "Lahore", ["COURIER_PARCEL", "ECOMMERCE_FULFILMENT", "DOOR_TO_DOOR"], ["South Asia", "Middle East & GCC", "Europe"], "info@slgtrax.com", "+92 21 111 118 729", "https://trax.pk", "Gulberg Tech & Logistics Hub, Lahore", ["Pakistan", "UAE", "United Kingdom"], "SECP-PK-00104", 9, 94, 1.8, "Mon-Sat 9am-10pm PKT", "BUDGET", "3-6 Days", "Tech-enabled parcel delivery and cross-border D2C e-commerce fulfilment from Lahore, Sialkot, and Faisalabad to global retail destinations.", 4.7, 1850],
  ["PakShaheen Freight & Customs", "FREIGHT_FORWARDER", "Pakistan", "PK", "Karachi", ["SEA_FCL", "SEA_LCL", "AIR_FREIGHT", "CUSTOMS_CLEARANCE"], ["South Asia", "Middle East & GCC", "Europe", "North America", "Asia-Pacific"], "info@pakshaheen.com.pk", "+92 21 3285 7790", "https://pakshaheen.com.pk", "Port Qasim & KPT Freight Terminal, Karachi", ["Pakistan", "China", "UAE", "Netherlands", "United Kingdom", "United States"], "PSW-CHA-00419", 28, 97, 2.5, "24/7 Port & Customs Desk", "MID_MARKET", "12-24 Days (Ocean) / 3-5 Days (Air)", "Licensed customs house broker, WeBOC/PSW clearance specialist, and FCL/LCL ocean & air freight forwarder serving Karachi, Port Qasim, and Sialkot Dry Port.", 4.8, 2310],
  ["DHL Express Global", "COURIER", "Germany", "DE", "Bonn", ["COURIER_PARCEL", "AIR_FREIGHT", "CUSTOMS_CLEARANCE", "DOOR_TO_DOOR"], ["Global", "Europe", "North America", "Middle East & GCC", "South Asia", "Asia-Pacific"], "quotes-dhl@demo.psswwe.com", "+92 300 0345346", "https://dhl.com", "Fritz-Erler-Strasse 5, Bonn, Germany", ["Germany", "Pakistan", "United Kingdom", "United States", "UAE", "China", "Singapore"], "DE-HRB-6792", 55, 99, 1.0, "24/7 Global Desk", "PREMIUM", "1-3 Days", "Worldwide time-definite express parcel and priority air freight across 220+ countries with automated customs clearance and end-to-end DDP visibility.", 4.9, 8900],
  ["FedEx Express & Trade Networks", "COURIER", "United States", "US", "Memphis", ["COURIER_PARCEL", "AIR_FREIGHT", "CUSTOMS_CLEARANCE", "DOOR_TO_DOOR"], ["Global", "North America", "Europe", "Asia-Pacific", "Middle East & GCC"], "fbosupport@fedex.com", "+1 800 463 3339", "https://fedex.com", "Memphis World Hub, Tennessee, USA", ["United States", "Canada", "United Kingdom", "Germany", "Pakistan", "UAE"], "US-DOT-008412", 53, 98, 1.2, "24/7 Global Desk", "PREMIUM", "2-4 Days", "International priority air express, heavy freight uplift, and US/EU trade brokerage powered by the Memphis and Charles de Gaulle super-hubs.", 4.9, 7650],
  ["UPS Supply Chain Solutions", "LOGISTICS_3PL", "United States", "US", "Atlanta", ["COURIER_PARCEL", "AIR_FREIGHT", "WAREHOUSING", "CUSTOMS_CLEARANCE"], ["Global", "North America", "Europe", "Asia-Pacific"], "quotes-ups@demo.psswwe.com", "+1 800 443 6379", "https://ups.com", "55 Glenlake Parkway, Atlanta, GA, USA", ["United States", "United Kingdom", "Germany", "Netherlands", "China", "UAE"], "US-FMC-00291", 117, 97, 1.5, "24/7 Global Desk", "PREMIUM", "2-5 Days", "Enterprise contract logistics, healthcare cold-chain, cross-border brokerage, and global parcel & air cargo delivery.", 4.8, 6400],
  ["Maersk Line Logistics", "SHIPPING_LINE", "Denmark", "DK", "Copenhagen", ["SEA_FCL", "SEA_LCL", "RAIL_FREIGHT", "WAREHOUSING", "CUSTOMS_CLEARANCE"], ["Global", "Europe", "Asia-Pacific", "Middle East & GCC", "South Asia", "North America"], "ae.export@maersk.com", "+45 33 001009", "https://maersk.com", "Esplanaden 50, Copenhagen, Denmark", ["Denmark", "Netherlands", "Pakistan", "UAE", "China", "United States", "United Kingdom"], "DK-CVR-22756214", 120, 98, 2.0, "24/7 Ocean Desk", "MID_MARKET", "14-28 Days", "Integrated container shipping, 20ft/40ft FCL & reefer capacity, inland intermodal rail, and port-to-door supply chain solutions.", 4.9, 9120],
  ["Kuehne+Nagel International", "FREIGHT_FORWARDER", "Switzerland", "CH", "Zurich", ["AIR_FREIGHT", "SEA_FCL", "SEA_LCL", "ROAD_FREIGHT", "CUSTOMS_CLEARANCE"], ["Global", "Europe", "North America", "Asia-Pacific", "Middle East & GCC"], "media@kuehne-nagel.com", "+41 44 786 95 11", "https://kuehne-nagel.com", "Schindellegi / Zurich, Switzerland", ["Switzerland", "Germany", "United Kingdom", "United States", "Singapore", "UAE", "Pakistan"], "CH-CHE-105928", 134, 97, 1.8, "24/7 Control Tower", "PREMIUM", "3-18 Days", "Global sea and air freight forwarding leader offering pharma-certified air charter, FCL/LCL consolidation, and European overland haulage.", 4.8, 5840],
  ["DB Schenker Global Freight", "FREIGHT_FORWARDER", "Germany", "DE", "Essen", ["AIR_FREIGHT", "ROAD_FREIGHT", "RAIL_FREIGHT", "SEA_FCL"], ["Europe", "Asia-Pacific", "North America", "Middle East & GCC"], "customerservice@dbschenker.com", "+49 201 87810", "https://dbschenker.com", "Kruppstrasse 4, Essen, Germany", ["Germany", "Netherlands", "Turkey", "China", "United Kingdom", "United States"], "DE-HRB-17482", 152, 96, 2.3, "24/7 European & Global Hub", "MID_MARKET", "3-15 Days", "European land transport powerhouse, Eurasia rail corridors, and global air & ocean contract logistics.", 4.8, 4720],
  ["Aramex Global Express", "COURIER", "United Arab Emirates", "AE", "Dubai", ["COURIER_PARCEL", "AIR_FREIGHT", "ECOMMERCE_FULFILMENT", "DOOR_TO_DOOR"], ["Middle East & GCC", "South Asia", "Europe", "Africa", "Asia-Pacific"], "quotes-aramex@demo.psswwe.com", "+971 600 544000", "https://aramex.com", "Dubai Logistics City, UAE", ["UAE", "Saudi Arabia", "Qatar", "Pakistan", "United Kingdom", "Egypt"], "AE-DXB-90412", 42, 97, 1.6, "24/7 MENA & South Asia Hub", "MID_MARKET", "2-4 Days", "Leading MENA and South Asia express courier, COD e-commerce cross-border logistics, and GCC air freight consolidator.", 4.8, 5190],
  ["DP World Logistics", "LOGISTICS_3PL", "United Arab Emirates", "AE", "Dubai", ["SEA_FCL", "SEA_LCL", "WAREHOUSING", "CUSTOMS_CLEARANCE"], ["Middle East & GCC", "South Asia", "Africa", "Europe", "Asia-Pacific"], "customerservice@dpworld.com", "+971 4 881 1110", "https://dpworld.com", "Jebel Ali Free Zone (JAFZA), Dubai, UAE", ["UAE", "Pakistan", "Saudi Arabia", "United Kingdom", "Netherlands", "Singapore"], "AE-JAFZA-11209", 19, 97, 2.1, "24/7 Port & Free Zone Hub", "MID_MARKET", "7-18 Days", "End-to-end maritime terminal operator, bonded JAFZA warehousing, and Port Qasim to Jebel Ali container & LCL consolidation.", 4.9, 6100],
];

export const ORIGINAL_VENDORS = ORIGINAL_VENDOR_ROWS.map(
  ([
    companyName, providerType, country, countryCode, city, serviceModes, regionsServed,
    contactEmail, contactPhone, website, headquarters, operatingCountries, registrationNumber,
    yearsInOperation, responseRatePct, avgResponseHours, serviceAvailability, priceRangeTier,
    typicalDeliveryDays, description, rating, completedShipments,
  ]) => ({
    companyName, providerType, country, countryCode, city, serviceModes, regionsServed,
    contactEmail, contactPhone, website, headquarters, operatingCountries, registrationNumber,
    yearsInOperation, responseRatePct, avgResponseHours, serviceAvailability, priceRangeTier,
    typicalDeliveryDays, description, verified: true, rating, completedShipments,
  })
);

type TemplateRow = [
  boolean, "B2B" | "B2C", string, string, string | null, string, string, string, string,
  string, string, string, string, string, string, number, number, number, string, number, string, string,
];

const INQUIRY_TEMPLATES = (
  [
    [true, "B2B", "EXPORTER", "Usman Tariq", "Sialkot ProGear Exports", "usman.sialkot@demo.psswwe.com", "+92 300 0002101", "AIR_FREIGHT", "Textiles & Apparel", "Pakistan", "Sialkot", "51310", "Germany", "Munich", "80331", 340, 1.8, 16, "DDP", 1950, "USD", "16 master cartons of custom teamwear & gloves. Need Sialkot pickup, export clearance, and DDP delivery to Munich."],
    [true, "B2B", "EXPORTER", "Ayesha Siddiqui", "Indus Valley Knitwear", "ayesha.lhr@demo.psswwe.com", "+92 321 0002102", "SEA_LCL", "Textiles & Apparel", "Pakistan", "Lahore", "54000", "United States", "New York", "10018", 1450, 6.2, 42, "FOB", 2300, "USD", "42 export cartons palletized at Sundar Industrial Estate, Lahore. Consolidated LCL sailing from Karachi to Port Newark/NY."],
    [true, "B2B", "B2B_ENTERPRISE", "Bilal Ahmed", "Karachi Precision Surgical", "bilal.khi@demo.psswwe.com", "+92 333 0002103", "COURIER_PARCEL", "Healthcare & Pharma", "Pakistan", "Karachi", "74200", "United Kingdom", "London", "EC1A 1BB", 48, 0.35, 4, "DDP", 520, "USD", "Stainless steel surgical instruments packed in 4 foam-lined boxes. Require urgent air express with commercial invoice clearance."],
    [true, "B2B", "EXPORTER", "Faisal Mahmood", "Chenab Home Textiles Ltd", "faisal.fsd@demo.psswwe.com", "+92 301 0002104", "SEA_FCL", "Textiles & Apparel", "Pakistan", "Faisalabad", "38000", "Netherlands", "Rotterdam", "3011 AA", 16800, 58, 320, "CIF", 4100, "USD", "1x 40ft HC container of cotton bed linen from Faisalabad Dry Port to Rotterdam. Require PSW export filing and marine insurance."],
    [true, "B2B", "ECOMMERCE", "Zainab Raza", "Lahore Heritage Leather", "zainab.lhr@demo.psswwe.com", "+92 345 0002105", "ECOMMERCE_FULFILMENT", "Retail & E-Commerce", "Pakistan", "Lahore", "54600", "United Arab Emirates", "Dubai", "00000", 185, 1.1, 12, "DDP", 890, "USD", "Handcrafted leather bags for Dubai e-commerce fulfilment center. Need fast customs-cleared DDP air transit."],
    [true, "B2B", "EXPORTER", "Kamran Qureshi", "Multan Agro & Mango Exporters", "kamran.mux@demo.psswwe.com", "+92 302 0002106", "AIR_FREIGHT", "Food & Perishables", "Pakistan", "Multan", "60000", "Saudi Arabia", "Riyadh", "11564", 920, 3.4, 60, "CIP", 2150, "USD", "Temperature-sensitive fresh produce crates requiring phytosanitary clearance and priority cooling uplift to RUH."],
    [true, "B2C", "INDIVIDUAL_B2C", "Hamza Javed", null, "hamza.isb@demo.psswwe.com", "+92 312 0002107", "DOOR_TO_DOOR", "Household & Personal Effects", "Pakistan", "Islamabad", "44000", "Canada", "Toronto", "M5V 2T6", 65, 0.45, 3, "DAP", 680, "USD", "3 heavy-duty boxes of personal clothing, books, and household items. Doorstep pickup in Sector F-7 Islamabad."],
    [true, "B2B", "IMPORTER", "Noman Sheikh", "Rawal Solar & Engineering", "noman.rwp@demo.psswwe.com", "+92 334 0002108", "CUSTOMS_CLEARANCE", "Industrial Machinery", "Pakistan", "Rawalpindi", "46000", "Qatar", "Doha", "00000", 780, 2.9, 8, "DDP", 1750, "USD", "Commercial switchgear and inverter assemblies in wooden crates. Require full export/import customs brokerage."],
    [true, "B2B", "EXPORTER", "Sadia Malik", "Lahore Artisan Rugs", "sadia.lhr@demo.psswwe.com", "+92 300 0002109", "AIR_FREIGHT", "Retail & E-Commerce", "Pakistan", "Lahore", "54000", "Australia", "Melbourne", "3000", 260, 1.5, 10, "DDP", 1620, "USD", "10 rolled hand-knotted wool rugs wrapped in waterproof poly-bales. Require door delivery to Melbourne showroom."],
    [false, "B2B", "IMPORTER", "Liam Carter", "PacificTech Distribution LLC", "liam.us@demo.psswwe.com", "+1 310 0003101", "SEA_FCL", "Commercial Electronics", "China", "Shenzhen", "518000", "United States", "Los Angeles", "90012", 14200, 32, 28, "CIF", 4600, "USD", "1x 40ft FCL smart home accessories from Yantian port to LA/Long Beach. Need ISF filing and drayage quote."],
    [false, "B2B", "B2B_ENTERPRISE", "Amira Al-Mansoor", "Emirates Luxe Retail Group", "amira.dxb@demo.psswwe.com", "+971 50 0003102", "AIR_FREIGHT", "Retail & E-Commerce", "United Arab Emirates", "Dubai", "00000", "United Kingdom", "London", "W1B 5AH", 420, 2.1, 20, "DDP", 2250, "USD", "High-value retail displays and packaged accessories from JAFZA Dubai to central London."],
    [false, "B2B", "EXPORTER", "Emre Yilmaz", "Anatolia Auto Components", "emre.ist@demo.psswwe.com", "+90 212 0003103", "ROAD_FREIGHT", "Automotive & Spare Parts", "Turkey", "Istanbul", "34000", "Germany", "Frankfurt", "60311", 3200, 14, 12, "DAP", 2700, "EUR", "12 Euro-pallets of precision brake calipers. Require bonded FTL/LTL road transport Istanbul to Frankfurt."],
    [false, "B2B", "B2B_ENTERPRISE", "Mei Lin Tan", "Straits BioMed Asia", "meilin.sg@demo.psswwe.com", "+65 6555 3104", "SEA_LCL", "Healthcare & Pharma", "Singapore", "Singapore", "018956", "Australia", "Sydney", "2000", 1150, 4.8, 18, "DDP", 2100, "USD", "Medical diagnostic consumables on heat-treated ISPM-15 pallets. Need Australian biosecurity clearance."],
    [false, "B2B", "EXPORTER", "Carlos Rivera", "GulfCoast Valve & Energy", "carlos.us@demo.psswwe.com", "+1 713 0003105", "SEA_FCL", "Industrial Machinery", "United States", "Houston", "77002", "Belgium", "Antwerp", "2000", 18500, 30, 14, "FOB", 3900, "USD", "1x 20ft heavy-duty container of industrial steel valves from Port of Houston to Antwerp."],
    [false, "B2B", "IMPORTER", "Oliver Bennett", "Thames Trade Imports", "oliver.uk@demo.psswwe.com", "+44 20 0003106", "COURIER_PARCEL", "Documents & Express Parcels", "United Kingdom", "London", "E14 5AB", "Pakistan", "Lahore", "54000", 18, 0.12, 2, "DDP", 290, "USD", "Urgent commercial engineering samples and signed tender documents from Canary Wharf to Lahore."],
  ] as readonly TemplateRow[]
).map(
  ([
    isPakistan, customerType, customerSegment, customerName, companyName, customerEmail, customerPhone,
    serviceMode, cargoType, originCountry, originCity, originPostalCode, destinationCountry, destinationCity,
    destinationPostalCode, weightKg, volumeCbm, pieces, incoterm, budgetMax, currency, notes,
  ]) => ({
    isPakistan, customerType, customerSegment, customerName, companyName, customerEmail, customerPhone,
    serviceMode, cargoType, originCountry, originCity, originPostalCode, destinationCountry, destinationCity,
    destinationPostalCode, weightKg, volumeCbm, pieces, incoterm, budgetMax, currency, notes,
  })
);

const PAKISTAN_TEMPLATES = INQUIRY_TEMPLATES.filter((t) => t.isPakistan);
const GLOBAL_TEMPLATES = INQUIRY_TEMPLATES.filter((t) => !t.isPakistan);

function templateToInquiryData(
  tpl: (typeof INQUIRY_TEMPLATES)[number],
  overrides: { referenceCode: string; targetDate: string; weightKg?: number; budgetMax?: number; status?: string; shipmentStage?: string; createdAt?: Date }
) {
  const { isPakistan: _isPk, ...fields } = tpl;
  void _isPk;
  return {
    ...fields,
    accessToken: genToken(),
    pickupRequired: true,
    deliveryRequired: true,
    expiresAt: futureDate(21),
    visibility: "PUBLIC",
    status: "OPEN",
    shipmentStage: "OPEN",
    emailVerified: true,
    ...overrides,
  };
}

const getSetting = async (key: string) => (await prisma.appSetting.findUnique({ where: { key } }))?.value ?? null;
const setSetting = async (key: string, value: string) => {
  await prisma.appSetting.upsert({ where: { key }, update: { value }, create: { key, value } });
};

export async function ensureOriginalMarketplaceData() {
  if ((await getSetting(ORIGINAL_SEED_KEY)) === "1") {
    if ((await getSetting(ORIGINAL_CONTACTS_SYNC_KEY)) !== "1") {
      for (const v of ORIGINAL_VENDORS) {
        await prisma.marketplaceVendor.updateMany({
          where: { companyName: v.companyName },
          data: { contactEmail: v.contactEmail, contactPhone: v.contactPhone },
        });
      }
      await setSetting(ORIGINAL_CONTACTS_SYNC_KEY, "1");
    }
    return { seeded: false, vendorsAdded: 0, inquiriesAdded: 0 };
  }

  let vendorsAdded = 0;
  let inquiriesAdded = 0;
  const existing = await prisma.marketplaceVendor.findMany({ select: { id: true, companyName: true } });
  const vendorNames = new Set(existing.map((ev) => ev.companyName.toLowerCase()));

  for (const v of ORIGINAL_VENDORS) {
    if (vendorNames.has(v.companyName.toLowerCase())) continue;
    await prisma.marketplaceVendor.create({ data: { ...v, emailVerified: true, isActive: true } });
    vendorNames.add(v.companyName.toLowerCase());
    vendorsAdded += 1;
  }

  const allVendors = await prisma.marketplaceVendor.findMany({
    where: { isActive: true, emailVerified: true },
    select: { id: true },
  });

  if (allVendors.length > 0) {
    for (let idx = 0; idx < INQUIRY_TEMPLATES.length; idx++) {
      const tpl = INQUIRY_TEMPLATES[idx];
      const isAwarded = idx === 2 || idx === 3 || idx === 9 || idx === 14;
      const isQuoted = !isAwarded && (idx % 2 === 0 || idx === 6);
      const status = isAwarded ? "AWARDED" : isQuoted ? "QUOTED" : "OPEN";
      const createdAt = new Date(Date.now() - (idx % 12) * 86_400_000);

      const inquiry = await prisma.marketplaceInquiry.create({
        data: templateToInquiryData(tpl, {
          referenceCode: genRefCode(),
          targetDate: futureDate(5 + (idx % 10)),
          status,
          shipmentStage: isAwarded && idx !== 14 ? "DELIVERED" : status,
          createdAt,
        }),
      });
      inquiriesAdded += 1;

      if (isQuoted || isAwarded) {
        const v1 = allVendors[idx % allVendors.length];
        const v2 = allVendors[(idx + 3) % allVendors.length];
        const isSea = tpl.serviceMode.startsWith("SEA");
        const q1 = await prisma.marketplaceQuote.create({
          data: {
            inquiryId: inquiry.id, vendorId: v1.id, price: Math.round(tpl.budgetMax * 0.88),
            currency: tpl.currency, transitDaysMin: isSea ? 14 : 3, transitDaysMax: isSea ? 20 : 5,
            validUntil: futureDate(14), serviceIncluded: `Door-to-Door ${tpl.incoterm} + Export/Import Clearance`,
            customsIncluded: true, insuranceIncluded: true,
            notes: "Confirmed carrier space allocation with live milestone tracking.",
            status: isAwarded ? "ACCEPTED" : "PENDING",
          },
        });
        if (v2.id !== v1.id) {
          await prisma.marketplaceQuote.create({
            data: {
              inquiryId: inquiry.id, vendorId: v2.id, price: Math.round(tpl.budgetMax * 0.95),
              currency: tpl.currency, transitDaysMin: isSea ? 12 : 2, transitDaysMax: isSea ? 18 : 4,
              validUntil: futureDate(14), serviceIncluded: `Priority Express ${tpl.incoterm}`,
              customsIncluded: true, insuranceIncluded: false,
              notes: "Direct priority uplift with dedicated account desk.",
              status: isAwarded ? "REJECTED" : "PENDING",
            },
          });
        }
        if (isAwarded) {
          await prisma.marketplaceInquiry.update({ where: { id: inquiry.id }, data: { awardedQuoteId: q1.id } });
        }
      }
    }
  }

  await setSetting(ORIGINAL_SEED_KEY, "1");
  return { seeded: true, vendorsAdded, inquiriesAdded };
}

export async function getMarketplaceBotStatus() {
  const [enabledRaw, lastRun, totalRaw] = await Promise.all([
    getSetting(BOT_ENABLED_KEY), getSetting(BOT_LAST_RUN_KEY), getSetting(BOT_TOTAL_CREATED_KEY),
  ]);
  return { enabled: enabledRaw !== "false", lastRun, totalCreated: Number(totalRaw ?? "0") || 0 };
}

export async function setMarketplaceBotEnabled(enabled: boolean) {
  await setSetting(BOT_ENABLED_KEY, enabled ? "true" : "false");
  return getMarketplaceBotStatus();
}

let lastBotCheckAt = 0;
const BOT_CHECK_INTERVAL_MS = 10 * 60 * 1000;

export async function runMarketplaceInquiryBot(options?: { force?: boolean; count?: 2 | 3 }) {
  const skip = (reason: string) => ({
    ran: false, reason, createdCount: 0, pakistanCount: 0, globalCount: 0, referenceCodes: [] as string[],
  });
  if (!options?.force && Date.now() - lastBotCheckAt < BOT_CHECK_INTERVAL_MS) {
    return skip("Check throttled");
  }
  lastBotCheckAt = Date.now();
  const status = await getMarketplaceBotStatus();
  if (!status.enabled && !options?.force) return skip("Bot is paused");
  if (!options?.force && status.lastRun && Date.now() - new Date(status.lastRun).getTime() < 72_000_000) {
    return skip("Already ran recently");
  }

  const batchCount: 2 | 3 = options?.count ?? (crypto.randomInt(0, 2) === 0 ? 2 : 3);
  const pkCount = batchCount === 3 ? 2 : crypto.randomInt(0, 5) < 3 ? 1 : 2;
  const globalCount = batchCount - pkCount;
  const picked = [
    ...[...PAKISTAN_TEMPLATES].sort(() => crypto.randomInt(-1, 2)).slice(0, pkCount),
    ...[...GLOBAL_TEMPLATES].sort(() => crypto.randomInt(-1, 2)).slice(0, globalCount),
  ];

  const referenceCodes: string[] = [];
  for (const tpl of picked) {
    const ref = genRefCode();
    await prisma.marketplaceInquiry.create({
      data: templateToInquiryData(tpl, {
        referenceCode: ref,
        targetDate: futureDate(4 + crypto.randomInt(1, 10)),
        weightKg: Number((tpl.weightKg * (0.9 + crypto.randomInt(0, 21) / 100)).toFixed(1)),
        budgetMax: Math.round(tpl.budgetMax * (0.92 + crypto.randomInt(0, 17) / 100)),
      }),
    });
    referenceCodes.push(ref);
  }

  await Promise.all([
    setSetting(BOT_LAST_RUN_KEY, new Date().toISOString()),
    setSetting(BOT_TOTAL_CREATED_KEY, String(status.totalCreated + referenceCodes.length)),
  ]);

  return { ran: true, createdCount: referenceCodes.length, pakistanCount: pkCount, globalCount, referenceCodes };
}
