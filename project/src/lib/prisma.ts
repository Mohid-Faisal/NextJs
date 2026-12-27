import { PrismaClient } from "@prisma/client";
import { Decimal } from "@prisma/client/runtime/library";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

const baseUrl = process.env.DATABASE_URL;
const datasourceUrl =
  baseUrl && baseUrl.includes("?")
    ? `${baseUrl}&statement_cache_size=0`
    : baseUrl
      ? `${baseUrl}?statement_cache_size=0`
      : undefined;

// Operations that return primitives (number) or { count: number } and never Decimal instances.
const SKIP_HYDRATE_OPS = new Set([
  "count",
  "updateMany",
  "deleteMany",
  "createMany",
]);

// Models with zero Decimal columns and zero relations to models with Decimal columns.
const NON_DECIMAL_MODELS = new Set([
  "RemoteArea",
  "Zone",
  "ZoneUpload",
  "Rate",
  "filename",
  "vendorservice",
  "DeliveryTime",
  "Agency",
  "Office",
  "DeliveryStatus",
  "ShippingMode",
  "PackagingType",
  "ServiceMode",
  "HsCode",
  "AppSetting",
  "AuditLog",
  "OrgSequence",
  "MarketplaceVendor",
  "MarketplaceInquiry",
  "MarketplaceMessage",
  "MarketplaceQuote",
  "MarketplacePlanConfig",
  "MarketplaceTaxRule",
  "MarketplaceNotification",
  "MarketplaceNotificationPreference",
]);

// JSON columns deserialized via JSON.parse can never contain Prisma Decimal instances.
const NON_DECIMAL_JSON_KEYS = new Set([
  "packages",
  "packageTotals",
  "calculatedValues",
  "trackingStatusHistory",
  "lineItems",
  "remoteAreaCompanies",
  "features",
  "scopes",
  "metadata",
  "reviews",
  "serviceModes",
  "regionsServed",
  "operatingCountries",
  "invitedVendorEmails",
  "attachments",
  "journeyEvents",
  "viewedVendorIds",
]);

function hydrateDecimals(value: unknown): unknown {
  if (value === null || typeof value !== "object") return value;
  if (value instanceof Decimal) return value.toNumber();
  if (value instanceof Date) return value;
  if (typeof Buffer !== "undefined" && Buffer.isBuffer(value)) return value;
  if (Array.isArray(value)) {
    if (value.length === 0) return value;
    let out: unknown[] | null = null;
    for (let i = 0; i < value.length; i++) {
      const prev = value[i];
      const next = hydrateDecimals(prev);
      if (next !== prev) {
        if (!out) out = value.slice(0, i);
        out.push(next);
      } else if (out) {
        out.push(prev);
      }
    }
    return out ?? value;
  }
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return value;
  const record = value as Record<string, unknown>;
  let out: Record<string, unknown> | null = null;
  for (const k in record) {
    if (!Object.prototype.hasOwnProperty.call(record, k)) continue;
    const prev = record[k];
    if (NON_DECIMAL_JSON_KEYS.has(k) || prev === null || typeof prev !== "object") {
      if (out) out[k] = prev;
      continue;
    }
    const next = hydrateDecimals(prev);
    if (next !== prev) {
      if (!out) {
        out = {};
        for (const existingKey in record) {
          if (existingKey === k) break;
          if (Object.prototype.hasOwnProperty.call(record, existingKey)) {
            out[existingKey] = record[existingKey];
          }
        }
      }
      out[k] = next;
    } else if (out) {
      out[k] = prev;
    }
  }
  return out ?? value;
}

const basePrisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log:
      process.env.NODE_ENV === "development"
        ? process.env.PRISMA_LOG_QUERIES === "1"
          ? ["query", "warn", "error"]
          : ["warn", "error"]
        : [],
    ...(datasourceUrl
      ? { datasources: { db: { url: datasourceUrl } } }
      : {}),
  });

export const prisma = basePrisma.$extends({
  query: {
    $allModels: {
      async $allOperations({ model, operation, args, query }) {
        const result = await query(args);
        if (SKIP_HYDRATE_OPS.has(operation) || (model && NON_DECIMAL_MODELS.has(model))) {
          return result;
        }
        return hydrateDecimals(result);
      },
    },
  },
}) as unknown as PrismaClient;

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = basePrisma;
}
