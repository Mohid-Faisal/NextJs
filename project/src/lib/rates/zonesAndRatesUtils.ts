export interface ZoneInput {
  code?: unknown;
  country?: unknown;
  zone?: unknown;
  service?: unknown;
  phoneCode?: unknown;
  isActive?: unknown;
}

export interface NormalizedZoneInput {
  code: string;
  country: string;
  zone: string;
  service: string;
  phoneCode: string | null;
  isActive: boolean;
}

export interface ZoneUniquenessCandidate {
  id?: number;
  code: string;
  country: string;
  zone: string;
  service: string;
  isActive?: boolean | null;
}

export interface RateInput {
  weight?: unknown;
  vendor?: unknown;
  service?: unknown;
  zone?: unknown;
  price?: unknown;
  docType?: unknown;
}

export interface NormalizedRateInput {
  weight: number;
  vendor: string;
  service: string;
  zone: string;
  price: number;
  docType: string;
}

export interface RateMatrixRow {
  weight: number;
  prices: Record<string, { id: number; price: number }>;
}

export interface ZoneMatrixColumn<T extends { zone: string; country: string; isActive?: boolean | null }> {
  zone: string;
  rows: T[];
  activeCount: number;
  inactiveCount: number;
}

export interface ZoneMatrix<T extends { zone: string; country: string; isActive?: boolean | null }> {
  columns: ZoneMatrixColumn<T>[];
  maxRows: number;
  totalCountries: number;
}

export interface RateMatrixGroup {
  docType: string;
  zones: string[];
  rows: RateMatrixRow[];
}

export interface ZoneLookupCandidate {
  id?: number;
  code: string;
  country: string;
  zone: string;
  service: string;
  phoneCode?: string | null;
}

export function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

export function computeCoveragePct(covered: number, total: number): number {
  if (!Number.isFinite(covered) || !Number.isFinite(total) || total <= 0) return 0;
  return round1((covered / total) * 100);
}

export function formatExactNumber(value: number | string | null | undefined): string {
  const n = Number(value ?? 0);
  if (!Number.isFinite(n)) return "0";
  return n.toLocaleString("en-US");
}

export function formatExactCurrency(
  value: number | string | null | undefined,
  currency = "PKR"
): string {
  const n = Number(value ?? 0);
  const safe = Number.isFinite(n) ? n : 0;
  return `${currency} ${safe.toLocaleString("en-US", {
    minimumFractionDigits: safe % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

export function escapeCsvCell(value: unknown): string {
  const str = String(value ?? "");
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

/**
 * Natural comparison for zone labels like "Zone 1", "Zone 2", "Zone 10", or "1", "2", "10", "A", "B".
 */
export function naturalZoneCompare(a: string, b: string): number {
  const sa = String(a ?? "").trim();
  const sb = String(b ?? "").trim();
  const re = /(\d+|\D+)/g;
  const pa = sa.match(re) ?? [];
  const pb = sb.match(re) ?? [];
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const ta = pa[i] ?? "";
    const tb = pb[i] ?? "";
    const na = /^\d+$/.test(ta) ? parseInt(ta, 10) : NaN;
    const nb = /^\d+$/.test(tb) ? parseInt(tb, 10) : NaN;
    if (!Number.isNaN(na) && !Number.isNaN(nb)) {
      if (na !== nb) return na - nb;
    } else {
      const cmp = ta.localeCompare(tb, undefined, { sensitivity: "base" });
      if (cmp !== 0) return cmp;
    }
  }
  return sa.localeCompare(sb, undefined, { sensitivity: "base" });
}

function parseZoneActiveFlag(raw: unknown): boolean {
  if (raw === undefined || raw === null || raw === "") return true;
  if (typeof raw === "boolean") return raw;
  if (typeof raw === "number") return raw !== 0;
  const normalized = String(raw).trim().toLowerCase();
  if (normalized === "false" || normalized === "0" || normalized === "inactive") return false;
  return true;
}

export function validateZoneRenameInput(raw: {
  service?: unknown;
  fromZone?: unknown;
  toZone?: unknown;
  syncRates?: unknown;
}):
  | { ok: true; data: { service: string; fromZone: string; toZone: string; syncRates: boolean } }
  | { ok: false; error: string } {
  const service = String(raw.service ?? "").trim().toLowerCase();
  const fromZone = String(raw.fromZone ?? "").trim();
  const toZone = String(raw.toZone ?? "").trim();
  const syncRates = raw.syncRates !== false;

  if (!service) return { ok: false, error: "Service is required." };
  if (!fromZone) return { ok: false, error: "Current zone name is required." };
  if (!toZone) return { ok: false, error: "New zone name is required." };
  if (toZone.length > 40) return { ok: false, error: "Zone label is too long (max 40 characters)." };
  if (fromZone === toZone) return { ok: false, error: "New zone name must be different from the current name." };

  return { ok: true, data: { service, fromZone, toZone, syncRates } };
}

export function validateZoneShiftInput(raw: {
  service?: unknown;
  entryIds?: unknown;
  targetZone?: unknown;
}):
  | { ok: true; data: { service: string; entryIds: number[]; targetZone: string } }
  | { ok: false; error: string } {
  const service = String(raw.service ?? "").trim().toLowerCase();
  const targetZone = String(raw.targetZone ?? "").trim();
  const rawIds = Array.isArray(raw.entryIds) ? raw.entryIds : [];

  if (!service) return { ok: false, error: "Service is required." };
  if (!targetZone) return { ok: false, error: "Target zone is required." };
  if (targetZone.length > 40) return { ok: false, error: "Zone label is too long (max 40 characters)." };

  const seen = new Set<number>();
  const entryIds: number[] = [];
  for (const item of rawIds) {
    const id = Number(item);
    if (Number.isInteger(id) && id > 0 && !seen.has(id)) {
      seen.add(id);
      entryIds.push(id);
    }
  }
  if (entryIds.length === 0) return { ok: false, error: "Select at least one country to shift." };
  if (entryIds.length > 500) return { ok: false, error: "You can shift up to 500 countries at a time." };

  return { ok: true, data: { service, entryIds, targetZone } };
}

export function findMissingZoneCountries<
  T extends { code: string; country: string; zone: string; phoneCode?: string | null; isActive?: boolean | null }
>(existingTargetRows: Array<{ code: string; country: string }>, sourceRows: T[]): T[] {
  const existingCodes = new Set<string>();
  const existingCountries = new Set<string>();
  for (const row of existingTargetRows) {
    const code = String(row.code ?? "").trim().toUpperCase();
    const country = String(row.country ?? "").trim().toLowerCase();
    if (code) existingCodes.add(code);
    if (country) existingCountries.add(country);
  }

  const seenCodes = new Set<string>();
  const seenCountries = new Set<string>();
  const missing: T[] = [];

  for (const row of sourceRows) {
    const code = String(row.code ?? "").trim().toUpperCase();
    const country = String(row.country ?? "").trim().toLowerCase();
    if ((code && existingCodes.has(code)) || (country && existingCountries.has(country))) {
      continue;
    }
    if ((code && seenCodes.has(code)) || (country && seenCountries.has(country))) {
      continue;
    }
    if (code) seenCodes.add(code);
    if (country) seenCountries.add(country);
    missing.push(row);
  }

  return missing.sort((a, b) =>
    String(a.country ?? "").localeCompare(String(b.country ?? ""), undefined, { sensitivity: "base" })
  );
}

export function validateZoneInput(
  raw: ZoneInput
): { ok: true; data: NormalizedZoneInput } | { ok: false; error: string } {
  const code = String(raw.code ?? "").trim().toUpperCase();
  const country = String(raw.country ?? "").trim();
  const zone = String(raw.zone ?? "").trim();
  const service = String(raw.service ?? "").trim().toLowerCase();
  const phoneCodeRaw = String(raw.phoneCode ?? "").trim();
  const isActive = parseZoneActiveFlag(raw.isActive);

  if (!service) return { ok: false, error: "Service is required." };
  if (!country) return { ok: false, error: "Country name is required." };
  if (!code) return { ok: false, error: "Country code is required." };
  if (!zone) return { ok: false, error: "Zone is required." };
  if (code.length > 16) return { ok: false, error: "Country code is too long." };
  if (country.length > 120) return { ok: false, error: "Country name is too long." };
  if (zone.length > 40) return { ok: false, error: "Zone label is too long." };
  if (phoneCodeRaw.length > 24) return { ok: false, error: "Phone code is too long." };

  return {
    ok: true,
    data: {
      code,
      country,
      zone,
      service,
      phoneCode: phoneCodeRaw || null,
      isActive,
    },
  };
}

/**
 * Returns the first existing zone row in the same service that already maps
 * the same country code or country name (regardless of active/inactive status).
 */
export function findDuplicateZoneEntry<T extends ZoneUniquenessCandidate>(
  existingRows: T[],
  candidate: { code?: string | null; country?: string | null; service?: string | null },
  excludeId?: number
): T | null {
  const svc = String(candidate.service ?? "").trim().toLowerCase();
  const code = String(candidate.code ?? "").trim().toUpperCase();
  const country = String(candidate.country ?? "").trim().toLowerCase();
  if (!svc || (!code && !country)) return null;

  for (const row of existingRows) {
    if (excludeId !== undefined && row.id === excludeId) continue;
    if (String(row.service ?? "").trim().toLowerCase() !== svc) continue;
    const rowCode = String(row.code ?? "").trim().toUpperCase();
    const rowCountry = String(row.country ?? "").trim().toLowerCase();
    if ((code && rowCode && rowCode === code) || (country && rowCountry && rowCountry === country)) {
      return row;
    }
  }
  return null;
}

export function formatDuplicateZoneMessage(
  duplicate: ZoneUniquenessCandidate,
  serviceDisplay?: string
): string {
  const statusLabel = duplicate.isActive === false ? "Inactive" : "Active";
  const codePart = duplicate.code ? ` (${duplicate.code})` : "";
  const svcLabel = (serviceDisplay || duplicate.service || "").trim();
  return `${duplicate.country}${codePart} is already assigned to ${duplicate.zone} (${statusLabel})${svcLabel ? ` for ${svcLabel}` : ""}.`;
}

export function deduplicateParsedZones<
  T extends { code: string; country: string; service: string }
>(entries: T[]): { unique: T[]; skippedCount: number } {
  const seenCodes = new Set<string>();
  const seenCountries = new Set<string>();
  const unique: T[] = [];
  let skippedCount = 0;

  for (const entry of entries) {
    const svc = String(entry.service ?? "").trim().toLowerCase();
    const code = String(entry.code ?? "").trim().toUpperCase();
    const country = String(entry.country ?? "").trim().toLowerCase();
    const codeKey = code ? `${svc}::${code}` : "";
    const countryKey = country ? `${svc}::${country}` : "";

    if ((codeKey && seenCodes.has(codeKey)) || (countryKey && seenCountries.has(countryKey))) {
      skippedCount += 1;
      continue;
    }
    if (codeKey) seenCodes.add(codeKey);
    if (countryKey) seenCountries.add(countryKey);
    unique.push(entry);
  }

  return { unique, skippedCount };
}

export function validateRateInput(
  raw: RateInput
): { ok: true; data: NormalizedRateInput } | { ok: false; error: string } {
  const vendor = String(raw.vendor ?? "").trim();
  const service = String(raw.service ?? "").trim();
  const zone = String(raw.zone ?? "").trim();
  const docType = String(raw.docType ?? "").trim() || "Non Document";
  const weight = Number(raw.weight);
  const price = Math.round(Number(raw.price));

  if (!vendor) return { ok: false, error: "Vendor is required." };
  if (!service) return { ok: false, error: "Service is required." };
  if (!zone) return { ok: false, error: "Zone is required." };
  if (!Number.isFinite(weight) || weight <= 0) {
    return { ok: false, error: "Weight must be greater than 0." };
  }
  if (!Number.isFinite(price) || price < 0) {
    return { ok: false, error: "Price must be a non-negative integer." };
  }
  if (zone.length > 40) return { ok: false, error: "Zone label is too long." };
  if (docType.length > 60) return { ok: false, error: "Document type is too long." };

  return {
    ok: true,
    data: {
      vendor,
      service,
      zone,
      docType,
      weight,
      price,
    },
  };
}

export function buildZoneMatrix<
  T extends { zone: string; country: string; isActive?: boolean | null }
>(rows: T[]): ZoneMatrix<T> {
  const byZone = new Map<string, T[]>();
  for (const row of rows) {
    const z = String(row.zone ?? "").trim() || "Unassigned";
    let bucket = byZone.get(z);
    if (!bucket) {
      bucket = [];
      byZone.set(z, bucket);
    }
    bucket.push(row);
  }

  const columns: ZoneMatrixColumn<T>[] = Array.from(byZone.entries())
    .sort(([a], [b]) => naturalZoneCompare(a, b))
    .map(([zone, items]) => {
      const sorted = [...items].sort((a, b) =>
        String(a.country ?? "").localeCompare(String(b.country ?? ""), undefined, {
          sensitivity: "base",
        })
      );
      let activeCount = 0;
      let inactiveCount = 0;
      for (const item of sorted) {
        if (item.isActive === false) inactiveCount += 1;
        else activeCount += 1;
      }
      return { zone, rows: sorted, activeCount, inactiveCount };
    });

  const maxRows = columns.reduce((max, col) => Math.max(max, col.rows.length), 0);
  return { columns, maxRows, totalCountries: rows.length };
}

export function buildRateMatrix(
  rates: Array<{ id: number; weight: number; zone: string; price: number; docType: string }>
): RateMatrixGroup[] {
  const byDocType = new Map<
    string,
    { zones: Set<string>; rows: Map<number, Record<string, { id: number; price: number }>> }
  >();

  for (const r of rates) {
    const doc = (r.docType || "Non Document").trim() || "Non Document";
    let group = byDocType.get(doc);
    if (!group) {
      group = { zones: new Set<string>(), rows: new Map() };
      byDocType.set(doc, group);
    }
    const z = String(r.zone ?? "").trim();
    group.zones.add(z);
    let cells = group.rows.get(r.weight);
    if (!cells) {
      cells = {};
      group.rows.set(r.weight, cells);
    }
    cells[z] = { id: r.id, price: r.price };
  }

  return Array.from(byDocType.entries())
    .sort(([a], [b]) => a.localeCompare(b, undefined, { sensitivity: "base" }))
    .map(([docType, group]) => ({
      docType,
      zones: Array.from(group.zones).sort(naturalZoneCompare),
      rows: Array.from(group.rows.entries())
        .sort(([wa], [wb]) => wa - wb)
        .map(([weight, prices]) => ({ weight, prices })),
    }));
}

export function matchZoneQuery<T extends ZoneLookupCandidate>(
  rows: T[],
  query: string
): T[] {
  const q = String(query ?? "").trim().toLowerCase();
  if (!q) return [];
  const exact = rows.filter(
    (r) =>
      r.code.toLowerCase() === q ||
      r.country.toLowerCase() === q ||
      (r.phoneCode ?? "").replace(/^\+/, "").toLowerCase() === q.replace(/^\+/, "")
  );
  if (exact.length > 0) return exact;
  return rows.filter(
    (r) =>
      r.country.toLowerCase().includes(q) ||
      r.code.toLowerCase().includes(q) ||
      (r.phoneCode ?? "").toLowerCase().includes(q)
  );
}
