import type { NextRequest } from "next/server";
import type ExcelJS from "exceljs";
import type { ZodType } from "zod";
import { Country } from "country-state-city";
import * as i18nCountries from "i18n-iso-countries";
import enLocale from "i18n-iso-countries/langs/en.json";
import { PDFParse } from "pdf-parse";
import { CanvasFactory } from "pdf-parse/worker";
import { prisma } from "@/lib/prisma";
import { getFirstWorksheet, parseCsvWorkbook, parseWorkbook, sheetToMatrix } from "@/lib/excel";
import { getColumnIndex } from "@/lib/core/format";
import { orgData, orgWhere } from "@/lib/core/tenant";
import type { SessionPayload } from "@/lib/core/auth";
import { createHandler, fail, HttpError, ok, verifyCallerPassword, type RateLimitOption } from "@/lib/api/handler";
import { checkBranchLimit } from "@/lib/billing/usage";
import { ensureZoneIsActiveColumn } from "@/lib/rates/zoneSchemaGuard";
import { lookupVendorRate } from "@/lib/server/ledger";

export interface RemoteAreaEntry {
  company: string; country: string; iataCode: string; low: string; high: string; city: string | null; filename: string;
}
export interface ParsedRateEntry {
  weight: number; vendor: string; service: string; zone: string; price: number; docType: string;
}
export interface ParsedZoneEntry {
  code: string; country: string; zone: string; service: string; phoneCode: string;
}
export interface ParsedFixedChargeEntry { weight: number; fixedCharge: number }
export interface RemoteAreaRecord {
  country?: string | null; iataCode?: string | null; low?: string | null; high?: string | null; city?: string | null; company?: string | null;
}

export const EXCEL_MIME_TYPES = [
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
];
export const isExcelMime = (file: File): boolean => EXCEL_MIME_TYPES.includes(file.type);

// ─── Country Normalization Cache ─────────────────────────────────────────────

const NOT_COUNTRY_WORDS = new Set(
  "LIST REMOTE AREA BY COUNTRY EFFECTIVE DATE DEFINED POST CODE CODES TOWN TOWNS PICKUP DELIVERY WOULD ATTRACT SURCHARGE REFER SERVICE GUIDE IMPORT EXPRESS SHIPMENTS SAME DIFFICULT SERVE CURRENCY PLEASE THE A AN OF AND OR IN TO FOR IS AS".split(" ")
);
const NOT_DATA_TOKENS = new Set(
  "REMOTE AREA LIST 2025 OF THE A AN ONE WOULD ATTRACT SURCHARGE REFER SERVICE GUIDE AMOUNT LOCAL CURRENCY IN AS OR AND TO FOR FROM SAME POST CODES TOWNS DELIVERY PICKUP IMPORT EXPRESS SHIPMENTS DEFINED ABSENCE SUBURB TOWN NAME DIFFICULT SERVE FOLLOWING PLEASE PAGE".split(" ")
);
const CUSTOM_COUNTRY_SYNONYMS = [
  "BAHAMAS", "GAMBIA", "USA", "US", "UNITED STATES", "UK", "UNITED KINGDOM", "UAE", "VIETNAM", "RUSSIA",
  "SYRIA", "SOUTH KOREA", "KOREA", "MOLDOVA", "TANZANIA", "VENEZUELA", "BOLIVIA", "BRUNEI", "IRAN", "LAOS",
  "MICRONESIA", "CZECH REPUBLIC", "SWAZILAND", "DR CONGO", "CONGO", "IVORY COAST",
];

let cachedCountryNames: Set<string> | null = null;

function getCountryNamesUpper(): Set<string> {
  if (cachedCountryNames) return cachedCountryNames;
  const set = new Set<string>(CUSTOM_COUNTRY_SYNONYMS);
  try { i18nCountries.registerLocale(enLocale); } catch { /* already registered */ }
  const add = (raw: string) => { const u = raw.toUpperCase(); set.add(u); set.add(u.replace(/[,.]/g, "")); };
  for (const c of Country.getAllCountries()) add(c.name);
  try {
    for (const val of Object.values(i18nCountries.getNames("en"))) {
      for (const n of Array.isArray(val) ? val : [val]) add(String(n));
    }
  } catch { /* ignore */ }
  for (const name of Array.from(set)) {
    if (name.startsWith("THE ")) set.add(name.slice(4));
    if (name.includes("REPUBLIC OF ")) set.add(name.replace("REPUBLIC OF ", ""));
    if (name.includes(",")) set.add(name.split(",")[0].trim());
    if (name.includes("(")) set.add(name.split("(")[0].trim());
  }
  return (cachedCountryNames = set);
}

const isKnownCountry = (raw: string): boolean => {
  const upper = raw.toUpperCase().replace(/[,.]/g, "");
  return getCountryNamesUpper().has(upper) && !NOT_COUNTRY_WORDS.has(upper);
};

// ─── Remote Area Parsing (PDF / Standard Excel & CSV / DHL Excel) ────────────

const COMPANY_STRIP = [/remote[-_\s]?areas?/i, /remote/i, /areas?/i, /lookup/i, /data/i, /list/i];

export function extractCompanyName(filename: string): string {
  const base = filename.replace(/\.(xlsx|xls|pdf|csv)$/i, "");
  let cleaned = base;
  for (const p of COMPANY_STRIP) cleaned = cleaned.replace(p, "");
  cleaned = cleaned.replace(/[-_\s]+/g, " ").trim();
  return cleaned || base || "Unknown";
}

function preprocessPdfTokens(tokens: string[]): string[] {
  const pass1: string[] = [];
  for (let i = 0; i < tokens.length; ) {
    if (/^[A-Za-z]\d[A-Za-z]$/.test(tokens[i]) && i + 1 < tokens.length && /^\d[A-Za-z0-9]{2}$/.test(tokens[i + 1])) {
      pass1.push(`${tokens[i]} ${tokens[i + 1]}`);
      i += 2;
    } else pass1.push(tokens[i++]);
  }
  const out: string[] = [];
  for (let i = 0; i < pass1.length; ) {
    if (out.length > 0 && (pass1[i] === "-" || pass1[i] === "–") && i + 1 < pass1.length) {
      out.push(`${out.pop()!}-${pass1[i + 1]}`);
      i += 2;
    } else out.push(pass1[i++]);
  }
  return out;
}

const PDF_SKIP_PHRASES = [
  "remote area by country", "effective date", "a remote area is defined",
  "please refer to your service guide", "remote area list", "surcharge amount in local currency",
];

async function parseDhlStylePdf(buffer: Buffer, company: string, filename: string): Promise<RemoteAreaEntry[]> {
  const parser = new PDFParse({ data: buffer, CanvasFactory });
  const result = await parser.getText();
  await parser.destroy();
  const text = (result?.text ?? "").replace(/(\d+)\s*[-–]\s*(\d+)/g, "$1-$2");

  const countries = getCountryNamesUpper();
  const isHeader = (t: string) => NOT_DATA_TOKENS.has(t.toUpperCase().replace(/[,.]/g, ""));
  const isZipOrRange = (t: string) => /[-–]/.test(t) || /^[\d.]+$/.test(t) || /^[A-Za-z0-9\s]+$/.test(t);
  const parsed: RemoteAreaEntry[] = [];
  let currentCountry = "";
  const push = (low: string, high: string, city: string | null = null) =>
    parsed.push({ company, country: currentCountry, iataCode: currentCountry, low, high, city, filename });

  for (const line of text.split(/\r?\n/)) {
    const l = line.toLowerCase().trim();
    if (!l || PDF_SKIP_PHRASES.some((p) => l.includes(p)) || (/^(\d{4}\s+)?\d{1,3}$/.test(l) && l.length <= 5) || /^remote\s*area\s*list\s*\d*$/i.test(l)) continue;

    const tokens = preprocessPdfTokens(line.trim().split(/\s+/).filter(Boolean));
    if (tokens.length === 0) continue;
    if (isKnownCountry(tokens[0])) currentCountry = tokens.shift()!.toUpperCase().replace(/[,.]/g, "");
    if (!currentCountry) continue;

    for (let i = 0; i < tokens.length; ) {
      const token = tokens[i];
      if (token === "-" || token === "–") { i += 1; continue; }
      const range = token.match(/^(.+?)\s*[-–]\s*(.+)$/);
      if (range) {
        const low = range[1].trim(), high = range[2].trim();
        if (low && high && !isHeader(low) && !isHeader(high)) push(low, high);
        i += 1;
      } else if (/^[\d.]+$/.test(token) || /^[A-Za-z0-9\s]+$/.test(token)) {
        if (!isHeader(token)) push(token, token);
        i += 1;
      } else {
        const parts = [token];
        i += 1;
        while (i < tokens.length && !isZipOrRange(tokens[i]) && !countries.has(tokens[i].toUpperCase())) parts.push(tokens[i++]);
        const city = parts.filter((p) => !isHeader(p)).join(" ").replace(/[,.]/g, "").trim();
        if (city && !/^\d{1,4}$/.test(city)) push("0", "0", city);
      }
    }
  }
  return parsed;
}

function parseDhlStyleExcel(workbook: ExcelJS.Workbook, company: string, filename: string): RemoteAreaEntry[] {
  const result: RemoteAreaEntry[] = [];
  for (const sheet of workbook.worksheets) {
    const raw = sheetToMatrix(sheet);
    const maxCols = raw.reduce((m, r) => Math.max(m, r.length), 0);
    for (let col = 0; col < maxCols; col++) {
      let currentCountry = "";
      for (const row of raw) {
        const rawCell = row[col];
        if (rawCell === undefined || rawCell === null || rawCell === "") continue;
        const val = String(rawCell).trim();
        const l = val.toLowerCase();
        if (!val || l.includes("remote area") || l.includes("effective date") || l.includes("please refer")) continue;
        if (isKnownCountry(val)) { currentCountry = val.toUpperCase().replace(/[,.]/g, ""); continue; }
        if (!currentCountry) continue;

        const range = val.match(/^([A-Za-z0-9.\s]+?)\s*[-–]\s*([A-Za-z0-9.\s]+)$/);
        const base = { company, country: currentCountry, iataCode: currentCountry, filename };
        if (range) result.push({ ...base, low: range[1].trim(), high: range[2].trim(), city: null });
        else if (typeof rawCell === "number" || /^[\d.]+$/.test(val) || /^[A-Za-z0-9\s]+$/.test(val)) result.push({ ...base, low: val, high: val, city: null });
        else result.push({ ...base, low: "0", high: "0", city: val });
      }
    }
  }
  return result;
}

export async function parseRemoteAreaFile(
  buffer: Buffer,
  filename: string,
  opts: { isPdf: boolean; isCsv: boolean }
): Promise<{ company: string; entries: RemoteAreaEntry[] }> {
  const company = extractCompanyName(filename);
  if (opts.isPdf) return { company, entries: await parseDhlStylePdf(buffer, company, filename) };

  const workbook = opts.isCsv ? await parseCsvWorkbook(buffer) : await parseWorkbook(buffer);
  const entries: RemoteAreaEntry[] = [];
  let standardCount = 0;

  for (const sheet of workbook.worksheets) {
    const raw = sheetToMatrix(sheet);
    if (raw.length === 0) continue;
    let headerIdx = 0;
    for (let i = 0; i < Math.min(10, raw.length); i++) {
      if (raw[i].some((c) => { const v = String(c ?? "").toLowerCase().trim(); return v.includes("country") || v.includes("iata"); })) {
        headerIdx = i; break;
      }
    }
    const headers = (raw[headerIdx] ?? []).map((c) => String(c ?? ""));
    const countryIdx = getColumnIndex(headers, "country");
    const iataIdx = getColumnIndex(headers, "iata", ["iata code", "code"]);
    if (countryIdx === -1 || iataIdx === -1) continue;

    const lowIdx = getColumnIndex(headers, "low");
    const highIdx = getColumnIndex(headers, "high");
    const cityIdx = getColumnIndex(headers, "city");
    const companyIdx = getColumnIndex(headers, "company", ["company name"]);
    const hasLH = lowIdx !== -1 && highIdx !== -1;

    for (let i = headerIdx + 1; i < raw.length; i++) {
      const row = raw[i];
      if (!row?.length) continue;
      const country = String(row[countryIdx] ?? "").trim();
      if (!country) continue;
      const low = hasLH ? String(row[lowIdx] ?? "").trim() : "";
      const high = hasLH ? String(row[highIdx] ?? "").trim() : "";
      const city = cityIdx !== -1 ? String(row[cityIdx] ?? "").trim() : null;
      const hasLHData = hasLH && low !== "" && high !== "";
      const hasCityData = Boolean(city && city.toLowerCase() !== "null");
      if (!hasLHData && !hasCityData) continue;

      entries.push({
        company: (companyIdx !== -1 ? String(row[companyIdx] ?? "").trim() : "") || company,
        country,
        iataCode: String(row[iataIdx] ?? country).trim(),
        low: hasLHData ? low : "0",
        high: hasLHData ? high : "0",
        city: hasCityData ? city : null,
        filename,
      });
      standardCount++;
    }
  }
  if (standardCount === 0) entries.push(...parseDhlStyleExcel(workbook, company, filename));
  return { company, entries };
}

// ─── Remote-Area Matching Helper ─────────────────────────────────────────────

export function computeRemoteAreaStatus(
  remoteAreas: RemoteAreaRecord[],
  country: string,
  city?: string | null,
  zip?: string | null
): { isRemote: boolean; companies: string[] } {
  if (!country) return { isRemote: false, companies: [] };
  const nameLower = (Country.getCountryByCode(country)?.name || country).toLowerCase();
  const codeLower = country.toLowerCase();

  let matching = remoteAreas.filter((a) => {
    const ac = (a.country?.toLowerCase() || "").trim();
    const ai = (a.iataCode?.toLowerCase() || "").trim();
    return ac === codeLower || ac === nameLower || ai === codeLower || ac.includes(nameLower) || nameLower.includes(ac);
  });
  if (!matching.length) matching = remoteAreas.filter((a) => (a.iataCode?.toLowerCase() || "").trim() === codeLower);
  if (!matching.length) return { isRemote: false, companies: [] };

  const matched = new Set<string>();
  const zipTrim = zip?.trim();
  if (zipTrim) {
    const zipNum = parseFloat(zipTrim);
    for (const a of matching) {
      if (!a.company) continue;
      const lowStr = String(a.low ?? "").trim(), highStr = String(a.high ?? "").trim();
      if (!Number.isNaN(zipNum)) {
        const low = parseFloat(lowStr), high = parseFloat(highStr);
        if (!Number.isNaN(low) && !Number.isNaN(high) && zipNum >= low && zipNum <= high) { matched.add(a.company); continue; }
      }
      if (lowStr.includes(zipTrim) || highStr.includes(zipTrim)) matched.add(a.company);
    }
  }
  const cityLower = city?.trim().toLowerCase();
  if (cityLower) {
    for (const a of matching) if (a.company && a.city?.toLowerCase() === cityLower) matched.add(a.company);
  }
  const companies = Array.from(matched);
  return { isRemote: companies.length > 0, companies };
}

export const formatRemoteCompanies = (companies: string[]): string | null =>
  companies.length > 0 ? JSON.stringify(companies) : null;

// ─── Rate / Zone / Fixed-Charge Excel Parsers ────────────────────────────────

const DOC_SECTION_MAP: Record<string, string> = {
  document: "Document", "non document": "Non Document", "fedex pak": "FedEx Pak", envelope: "Envelope",
};
const extractZoneLabel = (h: string): string =>
  (h.match(/Zone\s*(\d+[A-Za-z]?)/i) || h.match(/(\d+[A-Za-z]?)/))?.[1] || "";

export async function parseRatesWorkbook(buffer: Buffer, vendor: string, service: string): Promise<ParsedRateEntry[]> {
  const sheet = getFirstWorksheet(await parseWorkbook(buffer));
  const raw = sheet ? sheetToMatrix(sheet) : [];
  const parsed: ParsedRateEntry[] = [];
  let docType = "", weightIdx = -1;
  let zoneCols: { zoneStr: string; index: number }[] = [];

  for (const row of raw) {
    if (!row || row.every((c) => c === null || c === undefined || c === "")) continue;
    const first = String(row[0] ?? "").trim().toLowerCase();
    if (DOC_SECTION_MAP[first]) { docType = DOC_SECTION_MAP[first]; weightIdx = -1; zoneCols = []; continue; }

    if (row.some((c) => typeof c === "string" && (c.toLowerCase().includes("weight") || c.toLowerCase().includes("zone")))) {
      const headers = row.map((c) => String(c ?? "").trim());
      weightIdx = headers.findIndex((h) => h.toLowerCase().includes("weight"));
      zoneCols = headers
        .map((header, index) => ({ header, index }))
        .filter(({ header }) => header.toLowerCase().includes("zone") && /\d+/.test(header))
        .sort((a, b) => {
          const an = extractZoneLabel(a.header), bn = extractZoneLabel(b.header);
          return (parseInt(an.replace(/\D/g, "") || "0", 10) - parseInt(bn.replace(/\D/g, "") || "0", 10)) || an.localeCompare(bn, undefined, { numeric: true });
        })
        .map(({ header, index }) => ({ zoneStr: extractZoneLabel(header) || header.replace(/^Zone\s*/i, "").trim() || header, index }));
      continue;
    }

    if (!docType || weightIdx === -1 || !zoneCols.length) continue;
    const weight = parseFloat(String(row[weightIdx] ?? ""));
    if (Number.isNaN(weight)) continue;

    for (const { zoneStr, index } of zoneCols) {
      const cell = row[index];
      if (cell === null || cell === undefined || cell === "") continue;
      const price = parseFloat(typeof cell === "string" ? cell.replace(/,/g, "") : String(cell));
      if (!Number.isNaN(price)) parsed.push({ docType, weight, vendor, service, zone: zoneStr, price: Math.round(price) });
    }
  }
  return parsed;
}

export async function parseZonesWorkbook(buffer: Buffer, service: string): Promise<ParsedZoneEntry[]> {
  const sheet = getFirstWorksheet(await parseWorkbook(buffer));
  const raw = sheet ? sheetToMatrix(sheet, { defval: "" }) : [];
  const maxCol = raw[0]?.length ?? 0;
  const countryByLower = new Map(Country.getAllCountries().map((c) => [c.name.toLowerCase(), c]));
  const svc = service.toLowerCase();
  const parsed: ParsedZoneEntry[] = [];

  for (let col = 0; col < maxCol; col++) {
    let zoneName = String(raw[0]?.[col] ?? "").trim().replace(/\s+/g, " ");
    if (!zoneName && raw[1]) zoneName = String(raw[1][col] ?? "").trim().replace(/\s+/g, " ");
    if (!zoneName || !(/^Zone\s*\d+[A-Za-z]?$/i.test(zoneName) || /^\d+[A-Za-z]?$/.test(zoneName) || zoneName.toLowerCase().startsWith("zone"))) continue;
    if (/^\d+[A-Za-z]?$/.test(zoneName)) zoneName = `Zone ${zoneName}`;

    for (let r = 1; r < raw.length; r++) {
      const country = String(raw[r]?.[col] ?? "").trim();
      if (!country) continue;
      const hit = countryByLower.get(country.toLowerCase());
      parsed.push({ code: hit?.isoCode || "", country, zone: zoneName, service: svc, phoneCode: hit?.phonecode || "" });
    }
  }
  return parsed;
}

export async function parseFixedChargesWorkbook(buffer: Buffer): Promise<ParsedFixedChargeEntry[]> {
  const sheet = getFirstWorksheet(await parseWorkbook(buffer));
  const raw = sheet ? sheetToMatrix(sheet) : [];
  const entries: ParsedFixedChargeEntry[] = [];
  for (let i = 1; i < raw.length; i++) {
    const row = raw[i];
    if (!row || row.length < 2 || row.every((c) => c === null || c === undefined || c === "")) continue;
    const weight = parseFloat(String(row[0])), fixedCharge = parseFloat(String(row[1]));
    if (!Number.isNaN(weight) && !Number.isNaN(fixedCharge)) entries.push({ weight, fixedCharge });
  }
  return entries;
}

export async function upsertRateFilename(
  organizationId: number, vendor: string, service: string, fileType: "rate" | "zone", filename: string, uploadedAt = new Date()
): Promise<void> {
  await prisma.filename
    .upsert({
      where: { organizationId_vendor_service_fileType: { organizationId, vendor, service, fileType } },
      update: { filename, uploadedAt },
      create: { organizationId, filename, vendor, service, fileType, uploadedAt },
    })
    .catch((err) => console.warn(`Failed to store ${fileType} filename:`, err));
}

// ─── Rate Calculators (/api/rates/calc & /api/rate-calc) ─────────────────────

export function normalizeRateZoneKey(raw: string): string {
  const m = raw.match(/Zone\s*(\d+[A-Za-z]?)/i);
  const stripped = m ? m[1] : raw.replace(/^Zone\s*/i, "").trim() || raw;
  return stripped.replace(/^0+(\d)/, "$1");
}

export async function calculateSingleVendorRate(
  session: SessionPayload,
  body: Record<string, unknown>
): Promise<{ status: number; payload: Record<string, unknown> }> {
  const { weight, vendor, serviceMode, destination, fuelSurcharge = 0, discount = 0, packaging, profitPercentage = 0 } = body;
  if (!weight) return { status: 400, payload: { error: "Weight is required." } };
  const weightNumber = parseFloat(String(weight));
  if (Number.isNaN(weightNumber) || weightNumber <= 0) return { status: 400, payload: { error: "Weight must be a valid positive number." } };
  if (!destination) return { status: 400, payload: { error: "Destination is required." } };

  const match = await lookupVendorRate(prisma, {
    organizationId: session.organizationId,
    vendor: vendor ? String(vendor) : undefined,
    serviceMode: serviceMode ? String(serviceMode) : undefined,
    destination: String(destination),
    packaging: packaging ? String(packaging) : undefined,
    weight: weightNumber,
  });
  if (!match || match.vendorPrice <= 0) {
    let error = `No rates found for destination: ${destination} and weight: ${weightNumber}kg`;
    if (vendor && String(vendor).trim()) error += `, vendor: ${vendor}`;
    if (serviceMode && String(serviceMode).trim()) error += `, service: ${serviceMode}`;
    return { status: 404, payload: { error } };
  }

  const originalPrice = match.vendorPrice;
  const fixedCharge = match.fixedCharge || 0;
  const fuel = parseFloat(String(fuelSurcharge)) || 0;
  const discountPercentage = parseFloat(String(discount)) || 0;
  const profitPct = parseFloat(String(profitPercentage)) || 0;
  const discountAmount = (originalPrice * discountPercentage) / 100;
  const originalCost = originalPrice + fuel - discountAmount + fixedCharge;
  const profitPercentageAmount = (originalCost * profitPct) / 100;
  const totalCost = originalCost + profitPercentageAmount;

  return {
    status: 200,
    payload: {
      success: true, price: originalPrice, weight: match.weight, service: match.service, vendor: match.vendor, zone: match.zone,
      fuelSurcharge: fuel, discountPercentage, discountAmount, originalCost, profitPercentage: profitPct,
      profitPercentageAmount, totalCost, fixedCharge, vendorPrice: originalPrice,
      calculation: { originalPrice, fuelSurcharge: fuel, discountPercentage, discountAmount, totalCost, fixedCharge, vendorPrice: originalPrice },
    },
  };
}

export async function calculateMultiVendorRates(
  session: SessionPayload,
  body: Record<string, unknown>
): Promise<{ status: number; payload: Record<string, unknown> }> {
  const { origin, destination, weight, docType, height, width, length, profitPercentage } = body;
  if (!origin || !destination || !weight || !docType) {
    return { status: 400, payload: { error: "Origin, destination, weight, and document type are required." } };
  }
  const profitPercent = Number(profitPercentage) || 0;
  const profitMultiplier = 1 + profitPercent / 100;
  const volume = (Number(height) * Number(width) * Number(length)) / 5000;
  const weightNumber = volume > Number(weight) ? Math.ceil(volume) : parseFloat(String(weight));
  if (Number.isNaN(weightNumber) || weightNumber <= 0) return { status: 400, payload: { error: "Weight must be a valid positive number." } };

  const hasIsActive = await ensureZoneIsActiveColumn();
  const [fixedCharge, zoneRows, vendorServices] = await Promise.all([
    prisma.fixedCharge.findFirst({ where: orgWhere(session, { weight: weightNumber }), orderBy: { weight: "asc" } }),
    prisma.zone.findMany({ where: orgWhere(session, { country: { contains: String(destination) }, ...(hasIsActive ? { isActive: true } : {}) }), select: { zone: true, country: true, service: true } }),
    prisma.vendorservice.findMany({ where: orgWhere(session), select: { service: true } }),
  ]);
  if (!zoneRows.length) return { status: 404, payload: { error: `No zones found for destination: ${destination}` } };

  const activeServices = new Set(vendorServices.map((vs) => vs.service.toLowerCase()));
  const matchedServices = Array.from(
    new Set(zoneRows.map((z) => z.service).filter((s) => activeServices.has(s.toLowerCase())))
  );
  if (!matchedServices.length) {
    return { status: 404, payload: { error: `No rates found for destination: ${destination}, document type: ${docType}, and weight: ${weightNumber}kg` } };
  }

  const allDbRates = await prisma.rate.findMany({
    where: orgWhere(session, {
      service: { in: matchedServices },
      docType: String(docType),
      weight: { gte: weightNumber },
    }),
    select: { service: true, zone: true, vendor: true, weight: true, price: true },
    orderBy: { weight: "asc" },
  });
  const rateIndex = new Map<string, (typeof allDbRates)[0][]>();
  for (const r of allDbRates) {
    const key = `${r.service.toLowerCase()}|${normalizeRateZoneKey(r.zone)}`;
    const bucket = rateIndex.get(key) ?? [];
    if (!bucket.some((b) => b.vendor.toLowerCase() === r.vendor.toLowerCase())) bucket.push(r);
    rateIndex.set(key, bucket);
  }

  const matched: { zoneKey: string; country: string; service: string; vendor: string; weight: number; price: number }[] = [];
  for (const z of zoneRows) {
    const svc = z.service.toLowerCase();
    if (!activeServices.has(svc)) continue;
    const zoneKey = normalizeRateZoneKey(z.zone);
    for (const rate of rateIndex.get(`${svc}|${zoneKey}`) ?? []) {
      matched.push({ zoneKey, country: z.country, service: svc, vendor: rate.vendor, weight: rate.weight, price: rate.price });
    }
  }
  if (!matched.length) {
    return { status: 404, payload: { error: `No rates found for destination: ${destination}, document type: ${docType}, and weight: ${weightNumber}kg` } };
  }

  matched.sort((a, b) => a.price - b.price);
  const fc = fixedCharge?.fixedCharge ?? 0;
  const priceOf = (base: number) => ({ price: Math.round((base + fc) * profitMultiplier), originalPrice: base + fc });

  const allRates = matched.map((r) => ({ zone: r.zoneKey, weight: r.weight, vendor: r.vendor, service: r.service, ...priceOf(r.price) }));
  const zones = matched.map((r) => ({ zone: r.zoneKey, country: r.country, service: r.service, bestRate: { weight: r.weight, vendor: r.vendor, ...priceOf(r.price) } }));
  const top3Rates = allRates.slice(0, 3).map((r, i) => ({
    rank: i + 1, zone: r.zone, country: matched[i]?.country || "Unknown", service: r.service,
    bestRate: { weight: r.weight, price: r.price, vendor: r.vendor, originalPrice: r.originalPrice },
  }));
  const best = top3Rates[0];

  return {
    status: 200,
    payload: {
      success: true, profitPercentage: profitPercent,
      fixedCharge: fixedCharge ? { weight: fixedCharge.weight, amount: fixedCharge.fixedCharge } : null,
      zones, top3Rates,
      bestOverallRate: { zone: best.zone, country: best.country, service: best.service, bestRate: best.bestRate },
      allRates,
    },
  };
}

// ─── Shared Directory, Party & Branch Route Helpers ──────────────────────────

export function buildCountrySearchOr(search: string, fields: readonly string[], includeCountry = true): Record<string, unknown>[] {
  const or: Record<string, unknown>[] = fields.map((f) => ({ [f]: { contains: search } }));
  if (includeCountry) {
    const q = search.toLowerCase();
    const codes = Country.getAllCountries()
      .filter((c) => c.name.toLowerCase().includes(q) || c.isoCode.toLowerCase().includes(q))
      .map((c) => c.isoCode);
    if (codes.length > 0) or.push({ Country: { in: codes } });
  }
  return or;
}

export function resolveListSort(
  searchParams: URLSearchParams, validFields: readonly string[], defaultField = "id", defaultOrder: "asc" | "desc" = "desc"
): Record<string, "asc" | "desc"> {
  const field = searchParams.get("sortField") || defaultField;
  const order = searchParams.get("sortOrder") || defaultOrder;
  return { [validFields.includes(field) ? field : defaultField]: order === "asc" || order === "desc" ? order : defaultOrder };
}

export interface PartyBaseBody {
  companyname?: string; personname?: string; email?: string; phone?: string;
  country?: string; state?: string; city?: string; zip?: string; address?: string;
}

export const mapPartyFields = (b: PartyBaseBody) => ({
  CompanyName: b.companyname, PersonName: b.personname, Email: b.email, Phone: b.phone,
  Country: b.country, State: b.state, City: b.city, Zip: b.zip, Address: b.address,
});

export async function requirePasswordConfirmed(req: NextRequest, session: SessionPayload): Promise<void> {
  const body = (await req.json().catch(() => ({}))) as { password?: string };
  if (!body?.password) throw new HttpError(400, "Password is required for deletion");
  if (!(await verifyCallerPassword(session.userId, body.password))) throw new HttpError(401, "Incorrect password");
}

export function validateRequiredPartyFields(body: { companyname?: unknown; personname?: unknown; country?: unknown }): string | null {
  if (!body.companyname || String(body.companyname).trim() === "") return "Company Name is required.";
  if (!body.personname || String(body.personname).trim() === "") return "Person Name is required.";
  if (!body.country || String(body.country).trim() === "") return "Country is required.";
  return null;
}

export async function parseFlexibleBody(req: NextRequest): Promise<Record<string, unknown>> {
  const ct = req.headers.get("content-type") || "";
  try {
    if (ct.includes("application/json")) return (await req.json()) as Record<string, unknown>;
    if (ct.includes("application/x-www-form-urlencoded")) return Object.fromEntries(new URLSearchParams(await req.text()));
    if (ct.includes("multipart/form-data")) {
      const obj: Record<string, unknown> = {};
      for (const [k, v] of (await req.formData()).entries()) {
        if (k === "form" && typeof v === "string") { try { Object.assign(obj, JSON.parse(v)); } catch { /* ignore */ } }
        else obj[k] = v;
      }
      return obj;
    }
    const text = await req.text();
    try { return JSON.parse(text || "{}") as Record<string, unknown>; } catch { return Object.fromEntries(new URLSearchParams(text)); }
  } catch { return {}; }
}

const isP2002 = (err: unknown): boolean => typeof err === "object" && err !== null && (err as { code?: string }).code === "P2002";

interface BranchDelegate {
  findMany: (args: Record<string, unknown>) => Promise<unknown[]>;
  findFirst: (args: Record<string, unknown>) => Promise<{ id: number } | null>;
  create: (args: Record<string, unknown>) => Promise<unknown>;
  update: (args: Record<string, unknown>) => Promise<unknown>;
  delete: (args: Record<string, unknown>) => Promise<unknown>;
}

const getBranchDelegate = (model: "agency" | "office"): BranchDelegate =>
  (model === "agency" ? prisma.agency : prisma.office) as unknown as BranchDelegate;

export function createBranchCollectionRoutes(model: "agency" | "office", label: string) {
  const delegate = getBranchDelegate(model);
  const plural = model === "agency" ? "agencies" : "offices";
  const GET = createHandler({ errorMessage: `Failed to fetch ${plural}` }, async ({ session }) =>
    ok(await delegate.findMany({ where: orgWhere(session), orderBy: { code: "asc" } }))
  );
  const POST = createHandler({ errorMessage: `Failed to create ${label.toLowerCase()}` }, async ({ req, session }) => {
    const limit = await checkBranchLimit(session.organizationId);
    if (!limit.allowed) return fail(limit.message || "Branch limit reached", 403);
    const { code, name } = (await req.json()) as { code?: string; name?: string };
    if (!code || !name) return fail("Code and name are required", 400);
    try {
      return ok(await delegate.create({ data: orgData(session, { code, name }) }));
    } catch (err) {
      if (isP2002(err)) return fail(`${label} code already exists`, 400);
      throw err;
    }
  });
  return { GET, POST };
}

export function createBranchItemRoutes(
  model: "agency" | "office",
  label: string,
  opts: { permission?: string; rateLimit?: RateLimitOption; bodySchema?: ZodType<{ code: string; name: string }> } = {}
) {
  const delegate = getBranchDelegate(model);
  const lower = label.toLowerCase();
  const PUT = createHandler(
    { permission: opts.permission, rateLimit: opts.rateLimit, bodySchema: opts.bodySchema, parseIdParam: "id", errorMessage: `Failed to update ${lower}` },
    async ({ req, session, body, id }) => {
      const payload = (body ?? (await req.json())) as { code?: string; name?: string };
      if (!payload.code || !payload.name) return fail("Code and name are required", 400);
      const existing = await delegate.findFirst({ where: orgWhere(session, { id }) });
      if (!existing) return fail(`${label} not found`, 404);
      try {
        return ok(await delegate.update({ where: { id }, data: { code: payload.code, name: payload.name } }));
      } catch (err) {
        if (isP2002(err)) return fail(`${label} code already exists`, 400);
        throw err;
      }
    }
  );
  const DELETE = createHandler(
    { permission: opts.permission, rateLimit: opts.rateLimit, parseIdParam: "id", errorMessage: `Failed to delete ${lower}` },
    async ({ session, id }) => {
      const existing = await delegate.findFirst({ where: orgWhere(session, { id }) });
      if (!existing) return fail(`${label} not found`, 404);
      await delegate.delete({ where: { id } });
      return ok({ message: `${label} deleted successfully` });
    }
  );
  return { PUT, DELETE };
}
