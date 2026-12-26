export interface ZoneInput {
  code?: unknown;
  country?: unknown;
  zone?: unknown;
  service?: unknown;
  phoneCode?: unknown;
}

export interface NormalizedZoneInput {
  code: string;
  country: string;
  zone: string;
  service: string;
  phoneCode: string | null;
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

export function validateZoneInput(
  raw: ZoneInput
): { ok: true; data: NormalizedZoneInput } | { ok: false; error: string } {
  const code = String(raw.code ?? "").trim().toUpperCase();
  const country = String(raw.country ?? "").trim();
  const zone = String(raw.zone ?? "").trim();
  const service = String(raw.service ?? "").trim().toLowerCase();
  const phoneCodeRaw = String(raw.phoneCode ?? "").trim();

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
    },
  };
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
