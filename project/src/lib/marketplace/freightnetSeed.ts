import crypto from "node:crypto";
import { prisma } from "@/lib/prisma";

const FREIGHTNET_SEED_KEY = "marketplace_freightnet_seed_v1";
const FREIGHTNET_12M_KEY = "marketplace_freightnet_12m_v1";

type HubRow = [string, string, string, string, string, string, string, [string, string, string][]];

const GLOBAL_HUBS = (
  [
    ["Pakistan", "PK", "+92", "PSW-SECP", "South Asia", "USD", "(Pvt) Ltd", [
      ["Karachi", "74200", "KPT & Port Qasim / JIAP"], ["Lahore", "54000", "Allama Iqbal Intl / Lahore Dry Port"],
      ["Sialkot", "51310", "Sialkot Intl Airport & Dry Port"], ["Faisalabad", "38000", "Faisalabad Dry Port / M-3 Hub"],
      ["Islamabad", "44000", "Islamabad Intl Cargo Terminal"], ["Rawalpindi", "46000", "Rawalpindi Logistics Corridor"],
      ["Multan", "60000", "Multan Intl Air Cargo"], ["Gujranwala", "52250", "GT Road Industrial Hub"],
      ["Peshawar", "25000", "Torkham & Peshawar Air Cargo"],
    ]],
    ["United Arab Emirates", "AE", "+971", "AE-JAFZA", "Middle East & GCC", "USD", "LLC", [["Dubai", "00000", "Jebel Ali Port & DXB Cargo Village"], ["Abu Dhabi", "00000", "Khalifa Port & AUH Freight"], ["Sharjah", "00000", "Port Khalid & SHJ Air Hub"]]],
    ["United Kingdom", "GB", "+44", "UK-EORI", "Europe", "GBP", "Ltd", [["London", "EC1A 1BB", "LHR Heathrow & London Gateway"], ["Manchester", "M1 1AE", "MAN Cargo & Trafford Park"], ["Birmingham", "B1 1AA", "BHX Midlands Freight Hub"], ["Felixstowe", "IP11 3SY", "Port of Felixstowe Terminal"]]],
    ["United States", "US", "+1", "US-FMC", "North America", "USD", "Inc.", [["Newark", "07102", "Port Newark & EWR Air Cargo"], ["Los Angeles", "90012", "POLA / Long Beach & LAX"], ["Houston", "77002", "Port of Houston & IAH"], ["Chicago", "60601", "ORD Air Hub & Midwest Rail"], ["Savannah", "31401", "Garden City Container Terminal"]]],
    ["Germany", "DE", "+49", "DE-HRB", "Europe", "EUR", "GmbH", [["Hamburg", "20457", "Port of Hamburg Eurogate"], ["Frankfurt", "60311", "FRA CargoCity South"], ["Munich", "80331", "MUC Bavaria Air & Road Hub"], ["Duisburg", "47051", "Duisport Intermodal Rail"]]],
    ["China", "CN", "+86", "CN-MOC", "Asia-Pacific", "USD", "Co., Ltd", [["Shenzhen", "518000", "Yantian & Shekou Terminals"], ["Shanghai", "200000", "Yangshan Port & PVG Cargo"], ["Ningbo", "315000", "Ningbo-Zhoushan Deepwater"], ["Guangzhou", "510000", "Nansha Port & CAN Hub"]]],
    ["Netherlands", "NL", "+31", "NL-KVK", "Europe", "EUR", "B.V.", [["Rotterdam", "3011 AA", "Maasvlakte II Container Hub"], ["Amsterdam", "1012 JS", "AMS Schiphol Smart Cargo"]]],
    ["Singapore", "SG", "+65", "SG-UEN", "Asia-Pacific", "USD", "Pte Ltd", [["Singapore", "018956", "PSA Tuas & Changi Airfreight"]]],
    ["Saudi Arabia", "SA", "+966", "SA-CR", "Middle East & GCC", "USD", "Est.", [["Jeddah", "21442", "Jeddah Islamic Port & JED"], ["Riyadh", "11564", "Riyadh Dry Port & RUH"], ["Dammam", "31411", "King Abdulaziz Port"]]],
    ["Turkey", "TR", "+90", "TR-MERSIS", "Europe", "EUR", "A.S.", [["Istanbul", "34000", "Ambarli Port & IST Cargo"], ["Izmir", "35210", "Alsancak Aegean Port"]]],
    ["Canada", "CA", "+1", "CA-BN", "North America", "USD", "Corp.", [["Toronto", "M5V 2T6", "YYZ Pearson & CN Intermodal"], ["Vancouver", "V6B 1A1", "Port of Vancouver Deltaport"]]],
    ["Australia", "AU", "+61", "AU-ABN", "Asia-Pacific", "USD", "Pty Ltd", [["Sydney", "2000", "Port Botany & SYD Cargo"], ["Melbourne", "3000", "Port of Melbourne & MEL"]]],
    ["Malaysia", "MY", "+60", "MY-SSM", "Asia-Pacific", "USD", "Sdn Bhd", [["Port Klang", "42000", "Westports & KLIA Cargo"]]],
    ["Belgium", "BE", "+32", "BE-KBO", "Europe", "EUR", "NV", [["Antwerp", "2000", "Port of Antwerp-Bruges"]]],
    ["France", "FR", "+33", "FR-SIRET", "Europe", "EUR", "SAS", [["Paris", "75001", "CDG Roissy Air Cargo"], ["Marseille", "13002", "Fos-sur-Mer Container Port"]]],
    ["Italy", "IT", "+39", "IT-REA", "Europe", "EUR", "S.r.l.", [["Milan", "20121", "MXP Malpensa & Interporto"], ["Genoa", "16121", "Port of Genoa PSA"]]],
    ["Spain", "ES", "+34", "ES-CIF", "Europe", "EUR", "S.L.", [["Barcelona", "08001", "Port de Barcelona & BCN"], ["Valencia", "46001", "Valencia Container Terminal"]]],
    ["Qatar", "QA", "+974", "QA-CR", "Middle East & GCC", "USD", "W.L.L.", [["Doha", "00000", "Hamad Port & DOH Cargo"]]],
    ["South Korea", "KR", "+82", "KR-BRN", "Asia-Pacific", "USD", "Co., Ltd", [["Busan", "48926", "Busan New Port Terminal"], ["Seoul", "04524", "ICN Incheon Airfreight"]]],
    ["Japan", "JP", "+81", "JP-CN", "Asia-Pacific", "USD", "K.K.", [["Tokyo", "100-0001", "Port of Tokyo & NRT Cargo"], ["Osaka", "530-0001", "KIX Kansai & Kobe Port"]]],
    ["Brazil", "BR", "+55", "BR-CNPJ", "Latin America", "USD", "Ltda", [["Santos", "11013-000", "Port of Santos & GRU"]]],
    ["South Africa", "ZA", "+27", "ZA-CIPC", "Africa", "USD", "(Pty) Ltd", [["Durban", "4001", "Durban Container Terminal"], ["Johannesburg", "2000", "JNB OR Tambo Cargo"]]],
    ["Egypt", "EG", "+20", "EG-CR", "Africa", "USD", "S.A.E.", [["Alexandria", "21500", "Alexandria & Sokhna Ports"]]],
  ] as readonly HubRow[]
).map(([country, countryCode, dialCode, regPrefix, region, currency, legalSuffix, cities]) => ({
  country, countryCode, dialCode, regPrefix, region, currency, legalSuffix,
  cities: cities.map(([city, postal, gateway]) => ({ city, postal, gateway })),
}));

const NAME_PREFIXES = [
  "Meridian", "Apex", "Vanguard", "Horizon", "Atlas", "Beacon", "Pinnacle", "Summit",
  "Pacific", "Atlantic", "Continental", "Sterling", "Crown", "Emerald", "Orient", "Crescent",
  "Falcon", "Eagle", "Titan", "Pioneer", "United", "Global", "TransWorld", "InterLink",
  "EuroPort", "SeaBridge", "AirWave", "SkyLine", "SilkRoute", "TradeWind", "NorthStar",
  "SouthPort", "BlueWave", "PrimeGate", "SwiftLine", "AnchorPoint", "HarborLink", "CargoNet",
  "FreightLine", "PortMaster", "Vector", "Velocity", "Nexus", "BridgeWay", "CrossBorder",
  "OmniFreight", "Zenith", "Alpha", "Magnum", "Indus", "Delta", "Vertex", "Polaris",
];
const NAME_DESCRIPTORS = [
  "Freight Systems", "Maritime & Air", "Cargo Services", "Global Logistics",
  "Shipping & Forwarding", "Container Lines", "Express & Customs", "Supply Chain",
  "Air & Ocean", "Port Logistics", "NVOCC & Brokerage", "International Cargo",
  "Intermodal Solutions", "Trade Forwarding", "3PL & Fulfilment", "Transport Group",
];
const PROVIDER_TYPES_POOL: readonly [string, string[], string][] = [
  ["FREIGHT_FORWARDER", ["AIR_FREIGHT", "SEA_FCL", "SEA_LCL", "CUSTOMS_CLEARANCE"], "3-18 Days"],
  ["COURIER", ["COURIER_PARCEL", "AIR_FREIGHT", "DOOR_TO_DOOR", "ECOMMERCE_FULFILMENT"], "2-5 Days"],
  ["LOGISTICS_3PL", ["WAREHOUSING", "ECOMMERCE_FULFILMENT", "DOOR_TO_DOOR", "ROAD_FREIGHT"], "3-7 Days"],
  ["SHIPPING_LINE", ["SEA_FCL", "SEA_LCL", "RAIL_FREIGHT"], "14-28 Days"],
  ["CARGO_AGENT", ["AIR_FREIGHT", "ROAD_FREIGHT", "CUSTOMS_CLEARANCE", "COURIER_PARCEL"], "2-6 Days"],
  ["CUSTOMS_BROKER", ["CUSTOMS_CLEARANCE", "AIR_FREIGHT", "SEA_FCL", "SEA_LCL"], "1-3 Days Clearance"],
];
const ALL_MODES = [
  "AIR_FREIGHT", "SEA_FCL", "SEA_LCL", "COURIER_PARCEL", "ROAD_FREIGHT",
  "RAIL_FREIGHT", "CUSTOMS_CLEARANCE", "WAREHOUSING", "DOOR_TO_DOOR", "ECOMMERCE_FULFILMENT",
];
const CARGO_TYPES = [
  "Textiles & Apparel", "Commercial Electronics", "Healthcare & Pharma", "Industrial Machinery",
  "Automotive & Spare Parts", "Food & Perishables", "Retail & E-Commerce",
  "Household & Personal Effects", "Documents & Express Parcels", "Chemicals & Hazmat",
];
const INCOTERMS = ["DDP", "DAP", "FOB", "CIF", "EXW", "FCA"];
const PK_SHIPPER_NAMES = [
  "Ahmed Raza", "Muhammad Bilal", "Fatima Noor", "Usman Farooq", "Hina Khalid",
  "Zeeshan Malik", "Tariq Mahmood", "Saad Qureshi", "Amna Sheikh", "Hamza Butt",
  "Fawad Chaudry", "Sanaullah Khan", "Nadia Hussain", "Imran Siddiqui", "Hassan Javed",
  "Kiran Aslam", "Waqas Ali", "Maryam Tariq", "Salman Baig", "Zohaib Akhtar",
];
const GLOBAL_SHIPPER_NAMES = [
  "Marcus Weber", "Elena Rossi", "David Chen", "Sophia Lindqvist", "James Carter",
  "Aisha Al-Harbi", "Lucas Moreau", "Hiroshi Sato", "Priya Nair", "Carlos Mendoza",
  "Hannah Schmidt", "Liam O'Connor", "Yusuf Demir", "Chloe Martin", "Daniel Kim",
  "Mateo Silva", "Rachel Green", "Nadia Mansour", "Kofi Mensah", "Eva Kowalski",
];
const COMPANY_SUFFIXES = [
  "Exports", "Industries", "Trading Co.", "Supply Group", "Manufacturing",
  "Enterprises", "Distribution", "Global Retail", "Holdings", "Apparel",
];

const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const genToken = () => crypto.randomBytes(16).toString("hex");
const daysFromNow = (offsetDays: number) => new Date(Date.now() + offsetDays * 86_400_000).toISOString().slice(0, 10);

export function buildFreightnetVendors(existingLowerNames: Set<string> = new Set(), totalTarget = 230) {
  const usedNames = new Set(existingLowerNames);
  const vendors = [];
  for (let idx = 0; vendors.length < totalTarget && idx < 1500; idx++) {
    const hub = GLOBAL_HUBS[idx % GLOBAL_HUBS.length];
    const cityObj = hub.cities[Math.floor(idx / GLOBAL_HUBS.length) % hub.cities.length];
    const prefix = NAME_PREFIXES[(idx * 7 + Math.floor(idx / 11)) % NAME_PREFIXES.length];
    const desc = NAME_DESCRIPTORS[(idx * 3 + Math.floor(idx / 7)) % NAME_DESCRIPTORS.length];
    const companyName = `${prefix} ${cityObj.city} ${desc} ${hub.legalSuffix}`;
    if (usedNames.has(companyName.toLowerCase())) continue;
    usedNames.add(companyName.toLowerCase());

    const [providerType, serviceModes, typicalDeliveryDays] = PROVIDER_TYPES_POOL[idx % PROVIDER_TYPES_POOL.length];
    const slug = slugify(`${prefix}-${cityObj.city}-${idx}`);
    const phoneDigits = String(1000000 + ((idx * 7919) % 8999999));
    const regionsServed = Array.from(new Set([hub.region, GLOBAL_HUBS[(idx + 4) % GLOBAL_HUBS.length].region, "Global"]));
    const operatingCountries = Array.from(
      new Set([hub.country, GLOBAL_HUBS[(idx + 1) % GLOBAL_HUBS.length].country, GLOBAL_HUBS[(idx + 3) % GLOBAL_HUBS.length].country, "Pakistan"])
    );

    vendors.push({
      companyName, providerType, country: hub.country, countryCode: hub.countryCode, city: cityObj.city,
      serviceModes, regionsServed, operatingCountries,
      contactEmail: `fn-${slug}@demo.psswwe.com`,
      contactPhone: `${hub.dialCode} ${phoneDigits.slice(0, 3)} ${phoneDigits.slice(3)}`,
      website: `https://freightnet-partner-${slug.slice(0, 22)}.example.com`,
      headquarters: `${cityObj.gateway}, ${cityObj.city}`,
      registrationNumber: `${hub.regPrefix}-${10200 + idx}`,
      yearsInOperation: 3 + ((idx * 5) % 42),
      responseRatePct: 91 + (idx % 9),
      avgResponseHours: Number((1.1 + (idx % 14) * 0.25).toFixed(1)),
      serviceAvailability: idx % 3 === 0 ? "24/7 Control Tower" : "Mon-Sat Global Desk",
      priceRangeTier: idx % 5 === 0 ? "PREMIUM" : idx % 3 === 0 ? "BUDGET" : "MID_MARKET",
      typicalDeliveryDays,
      description: `Freightnet-listed ${providerType.toLowerCase().replace(/_/g, " ")} operating out of ${cityObj.gateway} (${cityObj.city}, ${hub.country}). Specializes in ${serviceModes.join(", ").replace(/_/g, " ")} across ${regionsServed.join(", ")}.`,
      verified: idx % 5 !== 4, emailVerified: true,
      rating: Math.min(5.0, Number((4.5 + (idx % 6) * 0.08).toFixed(1))),
      completedShipments: 140 + ((idx * 97) % 4800), isActive: true, isFeatured: idx < 12,
    });
  }
  return vendors;
}

export function buildFreightnetInquiries(totalTarget = 240, pkTarget = 144) {
  const [pkHub, ...intlHubs] = GLOBAL_HUBS;
  const inquiries = [];
  for (let i = 0; i < totalTarget; i++) {
    const isPk = i < pkTarget;
    const originHub = isPk ? pkHub : intlHubs[i % intlHubs.length];
    const originCity = originHub.cities[i % originHub.cities.length];
    const destHub = isPk ? intlHubs[(i * 3) % intlHubs.length] : i % 5 === 0 ? pkHub : intlHubs[(i + 5) % intlHubs.length];
    const destCity = destHub.cities[(i * 2) % destHub.cities.length];
    const serviceMode = ALL_MODES[i % ALL_MODES.length];
    const cargoType = CARGO_TYPES[(i * 3) % CARGO_TYPES.length];
    const incoterm = INCOTERMS[i % INCOTERMS.length];
    const isB2C = i % 7 === 0;
    const isSea = serviceMode === "SEA_FCL" || serviceMode === "SEA_LCL";
    const isCourier = serviceMode === "COURIER_PARCEL";
    const weightKg = isSea ? 2400 + ((i * 571) % 18000) : isCourier ? Number((2.5 + ((i * 7) % 45)).toFixed(1)) : 180 + ((i * 89) % 2400);
    const volumeCbm = isSea ? Number((4 + ((i * 3) % 52)).toFixed(1)) : Number(Math.max(0.2, weightKg / 220).toFixed(2));
    const pieces = isCourier ? 1 + (i % 5) : 4 + ((i * 3) % 120);
    const budgetMax = isSea ? 1800 + ((i * 211) % 4500) : isCourier ? 140 + ((i * 37) % 580) : 650 + ((i * 173) % 3200);
    const status = i % 5 === 0 ? "AWARDED" : i % 3 === 0 ? "QUOTED" : "OPEN";

    inquiries.push({
      referenceCode: `RFQ-FN-${1001 + i}`,
      customerType: isB2C ? "B2C" : "B2B",
      customerSegment: isB2C ? "INDIVIDUAL_B2C" : isPk ? (i % 2 === 0 ? "EXPORTER" : "B2B_ENTERPRISE") : i % 2 === 0 ? "IMPORTER" : "ECOMMERCE",
      customerName: (isPk ? PK_SHIPPER_NAMES : GLOBAL_SHIPPER_NAMES)[i % 20],
      companyName: isB2C ? null : `${originCity.city} ${COMPANY_SUFFIXES[i % COMPANY_SUFFIXES.length]}`,
      customerEmail: `fn-rfq-${1001 + i}@demo.psswwe.com`,
      customerPhone: `${originHub.dialCode} 300 ${String(1000000 + i).slice(0, 7)}`,
      accessToken: genToken(), serviceMode, cargoType,
      originCountry: originHub.country, originCity: originCity.city, originPostalCode: originCity.postal,
      destinationCountry: destHub.country, destinationCity: destCity.city, destinationPostalCode: destCity.postal,
      pickupRequired: true, deliveryRequired: true, weightKg, volumeCbm, pieces, incoterm,
      targetDate: daysFromNow(3 + (i % 14)), expiresAt: daysFromNow(25), visibility: "PUBLIC",
      budgetMax, currency: "USD",
      notes: `${pieces} pkgs (${weightKg} kg / ${volumeCbm} CBM) of ${cargoType} from ${originCity.city} (${originCity.gateway}) to ${destCity.city}, ${destHub.country}. Terms: ${incoterm}.`,
      status, shipmentStage: status === "AWARDED" && i % 10 !== 0 ? "DELIVERED" : status,
      emailVerified: true, createdAt: new Date(Date.now() - ((i * 3) % 360) * 86_400_000),
    });
  }
  return inquiries;
}

async function ensureFreightnet12MonthSpread(): Promise<void> {
  if ((await prisma.appSetting.findUnique({ where: { key: FREIGHTNET_12M_KEY } }))?.value === "1") return;
  const fnRows = await prisma.marketplaceInquiry.findMany({
    where: { referenceCode: { startsWith: "RFQ-FN-" } },
    orderBy: { id: "asc" },
    select: { id: true },
  });
  const now = Date.now();
  for (let start = 0; start < fnRows.length; start += 25) {
    await Promise.all(
      fnRows.slice(start, start + 25).map((row, offset) =>
        prisma.marketplaceInquiry.update({
          where: { id: row.id },
          data: { createdAt: new Date(now - (((start + offset) * 3) % 360) * 86_400_000) },
        })
      )
    );
  }
  await prisma.appSetting.upsert({ where: { key: FREIGHTNET_12M_KEY }, update: { value: "1" }, create: { key: FREIGHTNET_12M_KEY, value: "1" } });
}

export async function ensureFreightnetSeedData() {
  if ((await prisma.appSetting.findUnique({ where: { key: FREIGHTNET_SEED_KEY } }))?.value === "1") {
    await ensureFreightnet12MonthSpread();
    return { seeded: false, vendorsAdded: 0, inquiriesAdded: 0, quotesAdded: 0 };
  }

  const existingVendors = await prisma.marketplaceVendor.findMany({ select: { companyName: true } });
  const vendorsToCreate = buildFreightnetVendors(new Set(existingVendors.map((v) => v.companyName.toLowerCase())));
  const vendorsAdded = vendorsToCreate.length
    ? (await prisma.marketplaceVendor.createMany({ data: vendorsToCreate, skipDuplicates: true })).count
    : 0;
  const inqRes = await prisma.marketplaceInquiry.createMany({ data: buildFreightnetInquiries(), skipDuplicates: true });

  const [fnInquiries, activeVendors] = await Promise.all([
    prisma.marketplaceInquiry.findMany({
      where: { referenceCode: { startsWith: "RFQ-FN-" }, status: { in: ["QUOTED", "AWARDED"] } },
      select: { id: true, status: true, budgetMax: true, serviceMode: true },
    }),
    prisma.marketplaceVendor.findMany({ where: { isActive: true, emailVerified: true }, select: { id: true }, take: 120 }),
  ]);

  let quotesAdded = 0;
  if (fnInquiries.length > 0 && activeVendors.length > 0) {
    const quotesToCreate = fnInquiries.flatMap((inq, idx) => {
      const v1 = activeVendors[idx % activeVendors.length];
      const v2 = activeVendors[(idx + 7) % activeVendors.length];
      const base = inq.budgetMax ?? 1200;
      const isSea = inq.serviceMode === "SEA_FCL" || inq.serviceMode === "SEA_LCL";
      const rows = [
        {
          inquiryId: inq.id, vendorId: v1.id, price: Math.round(base * 0.87), currency: "USD",
          transitDaysMin: isSea ? 14 : 3, transitDaysMax: isSea ? 22 : 5, validUntil: daysFromNow(14),
          serviceIncluded: "Door-to-Door + Export/Import Customs", customsIncluded: true, insuranceIncluded: true,
          notes: "Confirmed Freightnet partner space allocation with milestone tracking.",
          status: inq.status === "AWARDED" ? "ACCEPTED" : "PENDING",
        },
      ];
      if (v2.id !== v1.id) {
        rows.push({
          inquiryId: inq.id, vendorId: v2.id, price: Math.round(base * 0.94), currency: "USD",
          transitDaysMin: isSea ? 12 : 2, transitDaysMax: isSea ? 19 : 4, validUntil: daysFromNow(14),
          serviceIncluded: "Priority Uplift & Brokerage", customsIncluded: true, insuranceIncluded: false,
          notes: "Direct carrier routing with priority customs release.",
          status: inq.status === "AWARDED" ? "REJECTED" : "PENDING",
        });
      }
      return rows;
    });
    quotesAdded = (await prisma.marketplaceQuote.createMany({ data: quotesToCreate, skipDuplicates: true })).count;

    const awardedQuotes = await prisma.marketplaceQuote.findMany({
      where: { status: "ACCEPTED", inquiry: { referenceCode: { startsWith: "RFQ-FN-" }, awardedQuoteId: null } },
      select: { id: true, inquiryId: true },
    });
    for (const aq of awardedQuotes) {
      await prisma.marketplaceInquiry.update({ where: { id: aq.inquiryId }, data: { awardedQuoteId: aq.id } });
    }
  }

  await prisma.appSetting.upsert({ where: { key: FREIGHTNET_SEED_KEY }, update: { value: "1" }, create: { key: FREIGHTNET_SEED_KEY, value: "1" } });
  return { seeded: true, vendorsAdded, inquiriesAdded: inqRes.count, quotesAdded };
}
