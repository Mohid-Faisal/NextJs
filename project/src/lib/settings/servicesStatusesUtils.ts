export interface DeliveryStatusItem {
  id: number;
  name: string;
  code: string | null;
  icon: string | null;
  color: string | null;
  order: number | null;
  status: string | null;
  shipmentCount?: number;
}

export interface ServiceModeItem {
  id: number;
  name: string;
  code: string | null;
  mode: string | null;
  currency: string | null;
  status: string | null;
  shipmentCount?: number;
  zoneCount?: number;
  rateCount?: number;
  vendorCount?: number;
}

export interface SimpleCatalogItem {
  id: number;
  name: string;
  code?: string | null;
  shipmentCount?: number;
}

export interface VendorServiceMapping {
  id: number;
  vendor: string;
  service: string;
  rateCount?: number;
}

export function toSlugCode(name: string): string {
  return String(name ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

export function formatExactNumber(value: number | string | null | undefined): string {
  const n = Number(value ?? 0);
  return Number.isFinite(n) ? n.toLocaleString("en-US") : "0";
}

export function escapeCsvCell(value: unknown): string {
  const str = String(value ?? "");
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function sortStatusesByOrder<T extends { order?: number | null; name: string }>(
  items: T[]
): T[] {
  return [...items].sort((a, b) => {
    const oa = typeof a.order === "number" && Number.isFinite(a.order) ? a.order : 0;
    const ob = typeof b.order === "number" && Number.isFinite(b.order) ? b.order : 0;
    if (oa !== ob) return oa - ob;
    return a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
  });
}

export function groupVendorServices<T extends { vendor: string; service: string }>(
  items: T[]
): Array<{ vendor: string; items: T[] }> {
  const map = new Map<string, T[]>();
  for (const item of items) {
    const list = map.get(item.vendor) ?? [];
    list.push(item);
    map.set(item.vendor, list);
  }
  return Array.from(map.entries())
    .sort(([a], [b]) => a.localeCompare(b, undefined, { sensitivity: "base" }))
    .map(([vendor, list]) => ({
      vendor,
      items: list.sort((x, y) =>
        x.service.localeCompare(y.service, undefined, { sensitivity: "base" })
      ),
    }));
}

export function validateStatusInput(input: {
  name?: unknown;
  code?: unknown;
  color?: unknown;
  order?: unknown;
  status?: unknown;
  icon?: unknown;
}): {
  ok: true;
  data: {
    name: string;
    code: string;
    color: string;
    order: number;
    status: "Active" | "Inactive";
    icon: string;
  };
} | { ok: false; error: string } {
  const name = String(input.name ?? "").trim();
  if (!name) return { ok: false, error: "Status name is required." };
  const code = String(input.code ?? "").trim() || toSlugCode(name);
  if (!code) return { ok: false, error: "Status code is required." };
  const colorRaw = String(input.color ?? "").trim() || "#4F46E5";
  const color = /^#[0-9a-fA-F]{3,8}$/.test(colorRaw) ? colorRaw : "#4F46E5";
  const order = Math.max(0, Math.round(Number(input.order) || 0));
  const status = String(input.status ?? "Active") === "Inactive" ? "Inactive" : "Active";
  const icon = String(input.icon ?? "Clock").trim() || "Clock";
  return { ok: true, data: { name, code, color, order, status, icon } };
}

export function validateServiceInput(input: {
  name?: unknown;
  code?: unknown;
  mode?: unknown;
  currency?: unknown;
  status?: unknown;
}): {
  ok: true;
  data: {
    name: string;
    code: string;
    mode: string;
    currency: string;
    status: "Active" | "Inactive";
  };
} | { ok: false; error: string } {
  const name = String(input.name ?? "").trim();
  if (!name) return { ok: false, error: "Service name is required." };
  const code = String(input.code ?? "").trim() || toSlugCode(name);
  const mode = String(input.mode ?? "Air").trim() || "Air";
  const currency = String(input.currency ?? "USD").trim().toUpperCase() || "USD";
  const status = String(input.status ?? "Active") === "Inactive" ? "Inactive" : "Active";
  return { ok: true, data: { name, code, mode, currency, status } };
}
