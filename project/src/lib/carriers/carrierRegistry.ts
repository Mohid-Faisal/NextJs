import {
  fetchDhlTracking,
  mapDhlEventToStage,
  maskSecret,
  mergeDhlEventsIntoHistory,
  type DhlEvent,
  type DhlFetchResult,
} from "@/lib/carriers/dhlTracking";
import { parseTrackingHistory } from "@/lib/shipments/shipmentService";

export const PLATFORM_CARRIER_PREFIX = "platform:carrier:";
const CACHE_TTL_MS = 60_000;
const AUTO_SYNC_THROTTLE_MS = 30 * 60_000;
const AUTO_SYNC_MAX_ENTRIES = 5_000;
const TOKEN_CACHE_BUFFER_MS = 60_000;

export type BuiltinCarrierId = "dhl" | "fedex" | "ups" | "usps";

export interface PlatformCarrierConfig {
  id: string;
  isCustom: boolean;
  name: string;
  description: string;
  enabled: boolean;
  sandbox: boolean;
  apiKey: string;
  apiSecret: string;
  accountNumber: string;
  // Custom REST carrier fields
  matchKeywords: string[];
  trackingUrlTemplate: string;
  sandboxUrlTemplate: string;
  authHeaderName: string;
  authPrefix: string;
  // Metadata
  needsSecret: boolean;
  keyLabel: string;
  secretLabel?: string;
  accountLabel: string;
  howToConfigure: string[];
  updatedAt?: string;
}

export interface PublicCarrierView {
  id: string;
  isCustom: boolean;
  name: string;
  description: string;
  enabled: boolean;
  sandbox: boolean;
  configured: boolean;
  maskedKey: string;
  maskedSecret: string;
  hasSecret: boolean;
  accountNumber: string;
  matchKeywords: string[];
  trackingUrlTemplate: string;
  sandboxUrlTemplate: string;
  authHeaderName: string;
  authPrefix: string;
  needsSecret: boolean;
  keyLabel: string;
  secretLabel?: string;
  accountLabel: string;
  howToConfigure: string[];
  updatedAt?: string;
}

export const BUILTIN_CARRIERS: Record<
  BuiltinCarrierId,
  Pick<
    PlatformCarrierConfig,
    "id" | "name" | "description" | "needsSecret" | "keyLabel" | "secretLabel" | "accountLabel" | "howToConfigure" | "matchKeywords"
  >
> = {
  dhl: {
    id: "dhl",
    name: "DHL Express",
    description: "DHL Unified Shipment Tracking across international air & express shipments.",
    needsSecret: false,
    keyLabel: "API KEY",
    accountLabel: "ACCOUNT NUMBER",
    matchKeywords: ["DHL"],
    howToConfigure: [
      "Log in at developer.dhl.com and open (or create) your app.",
      "Click Edit and subscribe to 'Shipment Tracking - Unified' (required for international DHL Express AWBs).",
      "Copy your API Key below. Leave Account Number optional for tracking-only access.",
      "Toggle Sandbox off for live tracking, click Test Connection, then Save Config.",
    ],
  },
  fedex: {
    id: "fedex",
    name: "FedEx",
    description: "FedEx Track API v1 using OAuth2 client credentials.",
    needsSecret: true,
    keyLabel: "API KEY (CLIENT ID)",
    secretLabel: "API SECRET",
    accountLabel: "ACCOUNT NUMBER",
    matchKeywords: ["FEDEX", "FDX"],
    howToConfigure: [
      "Log in at developer.fedex.com and create a project with 'Track API' enabled.",
      "Copy the API Key (Client ID) and Secret Key from the Production or Sandbox tab.",
      "Enter your FedEx Account Number (optional for basic tracking).",
      "Toggle Sandbox to match the credentials, click Test Connection, then Save Config.",
    ],
  },
  ups: {
    id: "ups",
    name: "UPS",
    description: "UPS Track API v1 with OAuth2 token auth (also auto-detects 1Z tracking numbers).",
    needsSecret: true,
    keyLabel: "CLIENT ID (API KEY)",
    secretLabel: "CLIENT SECRET",
    accountLabel: "ACCOUNT NUMBER",
    matchKeywords: ["UPS"],
    howToConfigure: [
      "Log in at developer.ups.com and create an app with the 'Track' product.",
      "Copy the Client ID and Client Secret into the fields below.",
      "Toggle Sandbox to match UPS test vs production credentials.",
      "Click Test Connection to verify OAuth2 authentication, then Save Config.",
    ],
  },
  usps: {
    id: "usps",
    name: "USPS",
    description: "USPS Tracking v3 API with OAuth2 client credentials.",
    needsSecret: true,
    keyLabel: "CONSUMER KEY (API KEY)",
    secretLabel: "CONSUMER SECRET",
    accountLabel: "ACCOUNT NUMBER",
    matchKeywords: ["USPS"],
    howToConfigure: [
      "Sign in at developer.usps.com and register an app with Tracking v3 enabled.",
      "Copy your Consumer Key and Consumer Secret below.",
      "Use Sandbox for tem.usps.com testing or switch off for apis.usps.com production.",
      "Click Test Connection, then Save Config.",
    ],
  },
};

const BUILTIN_IDS: BuiltinCarrierId[] = ["dhl", "fedex", "ups", "usps"];

// ─── Caches ──────────────────────────────────────────────────────────────────

let carriersCache: { expiresAt: number; data: PlatformCarrierConfig[] } | null = null;
let carriersInFlight: Promise<PlatformCarrierConfig[]> | null = null;
const oauthTokenCache = new Map<string, { token: string; expiresAt: number }>();
const autoSyncThrottle = new Map<number, number>();

export function invalidatePlatformCarriersCache(): void {
  carriersCache = null;
  carriersInFlight = null;
  oauthTokenCache.clear();
}

export function clearAutoSyncThrottle(): void {
  autoSyncThrottle.clear();
}

function toPublicView(c: PlatformCarrierConfig): PublicCarrierView {
  const configured = c.isCustom
    ? Boolean(c.trackingUrlTemplate.trim() && (c.apiKey.trim() || !c.authHeaderName.trim()))
    : c.needsSecret
      ? Boolean(c.apiKey.trim() && c.apiSecret.trim())
      : Boolean(c.apiKey.trim());
  return {
    id: c.id,
    isCustom: c.isCustom,
    name: c.name,
    description: c.description,
    enabled: c.enabled,
    sandbox: c.sandbox,
    configured,
    maskedKey: maskSecret(c.apiKey),
    maskedSecret: maskSecret(c.apiSecret),
    hasSecret: Boolean(c.apiSecret.trim()),
    accountNumber: c.accountNumber,
    matchKeywords: c.matchKeywords,
    trackingUrlTemplate: c.trackingUrlTemplate,
    sandboxUrlTemplate: c.sandboxUrlTemplate,
    authHeaderName: c.authHeaderName,
    authPrefix: c.authPrefix,
    needsSecret: c.needsSecret,
    keyLabel: c.keyLabel,
    secretLabel: c.secretLabel,
    accountLabel: c.accountLabel,
    howToConfigure: c.howToConfigure,
    updatedAt: c.updatedAt,
  };
}

function normalizeCarrierRecord(key: string, rawValue: string | null | undefined): PlatformCarrierConfig | null {
  const id = key.slice(PLATFORM_CARRIER_PREFIX.length);
  let parsed: Record<string, any> = {};
  if (rawValue) {
    try {
      parsed = JSON.parse(rawValue) as Record<string, any>;
    } catch {
      parsed = {};
    }
  }

  if (id in BUILTIN_CARRIERS) {
    const meta = BUILTIN_CARRIERS[id as BuiltinCarrierId];
    return {
      ...meta,
      isCustom: false,
      enabled: Boolean(parsed.enabled),
      sandbox: parsed.sandbox !== undefined ? Boolean(parsed.sandbox) : true,
      apiKey: typeof parsed.apiKey === "string" ? parsed.apiKey.trim() : "",
      apiSecret: typeof parsed.apiSecret === "string" ? parsed.apiSecret.trim() : "",
      accountNumber: typeof parsed.accountNumber === "string" ? parsed.accountNumber.trim() : "",
      trackingUrlTemplate: "",
      sandboxUrlTemplate: "",
      authHeaderName: "",
      authPrefix: "",
      updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : undefined,
    };
  }

  if (!id.startsWith("custom:")) return null;
  const keywords = Array.isArray(parsed.matchKeywords)
    ? parsed.matchKeywords.map((k: unknown) => String(k).trim().toUpperCase()).filter(Boolean)
    : [];
  return {
    id,
    isCustom: true,
    name: typeof parsed.name === "string" && parsed.name.trim() ? parsed.name.trim() : id.slice(7),
    description: typeof parsed.description === "string" ? parsed.description : "Custom REST tracking carrier",
    enabled: Boolean(parsed.enabled),
    sandbox: Boolean(parsed.sandbox),
    apiKey: typeof parsed.apiKey === "string" ? parsed.apiKey.trim() : "",
    apiSecret: typeof parsed.apiSecret === "string" ? parsed.apiSecret.trim() : "",
    accountNumber: typeof parsed.accountNumber === "string" ? parsed.accountNumber.trim() : "",
    matchKeywords: keywords,
    trackingUrlTemplate: typeof parsed.trackingUrlTemplate === "string" ? parsed.trackingUrlTemplate.trim() : "",
    sandboxUrlTemplate: typeof parsed.sandboxUrlTemplate === "string" ? parsed.sandboxUrlTemplate.trim() : "",
    authHeaderName: typeof parsed.authHeaderName === "string" ? parsed.authHeaderName.trim() : "Authorization",
    authPrefix: typeof parsed.authPrefix === "string" ? parsed.authPrefix : "Bearer ",
    needsSecret: false,
    keyLabel: "API KEY / TOKEN",
    accountLabel: "ACCOUNT NUMBER",
    howToConfigure: [
      "Enter the carrier's GET tracking endpoint URL containing {trackingNumber}.",
      "Set Match Keywords (e.g. DPD, SKYNET) so matching shipments sync automatically.",
      "Specify the Auth Header Name (e.g. X-API-Key or Authorization) and optional prefix (e.g. 'Bearer ').",
      "Supports JSON arrays at events, trackingEvents, scans, history, data.events, or shipments[0].events.",
    ],
    updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : undefined,
  };
}

export async function getPlatformCarriersCached(prisma: any): Promise<PlatformCarrierConfig[]> {
  if (carriersCache && carriersCache.expiresAt > Date.now()) {
    return carriersCache.data;
  }
  if (carriersInFlight) return carriersInFlight;

  carriersInFlight = (async () => {
    const rows: Array<{ key: string; value: string }> = await prisma.appSetting.findMany({
      where: { key: { startsWith: PLATFORM_CARRIER_PREFIX } },
      select: { key: true, value: true },
    });
    const byId = new Map<string, PlatformCarrierConfig>();
    for (const row of rows) {
      const normalized = normalizeCarrierRecord(row.key, row.value);
      if (normalized) byId.set(normalized.id, normalized);
    }

    const result: PlatformCarrierConfig[] = BUILTIN_IDS.map((bid) => {
      const existing = byId.get(bid);
      if (existing) return existing;
      const meta = BUILTIN_CARRIERS[bid];
      return {
        ...meta,
        isCustom: false,
        enabled: false,
        sandbox: true,
        apiKey: bid === "dhl" ? (process.env.DHL_API_KEY || "").trim() : "",
        apiSecret: "",
        accountNumber: "",
        trackingUrlTemplate: "",
        sandboxUrlTemplate: "",
        authHeaderName: "",
        authPrefix: "",
      };
    });

    for (const [id, cfg] of byId.entries()) {
      if (cfg.isCustom) result.push(cfg);
      else if (!BUILTIN_IDS.includes(id as BuiltinCarrierId)) result.push(cfg);
    }

    carriersCache = { expiresAt: Date.now() + CACHE_TTL_MS, data: result };
    return result;
  })().finally(() => {
    carriersInFlight = null;
  });

  return carriersInFlight;
}

export async function listPublicPlatformCarriers(prisma: any): Promise<PublicCarrierView[]> {
  const all = await getPlatformCarriersCached(prisma);
  return all.map(toPublicView);
}

export function slugifyCustomCarrierId(name: string): string {
  const slug = name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return `custom:${slug || `carrier-${Date.now()}`}`;
}

export async function savePlatformCarrierConfig(
  prisma: any,
  input: {
    id?: string;
    name?: string;
    description?: string;
    enabled?: boolean;
    sandbox?: boolean;
    apiKey?: string;
    apiSecret?: string;
    clearCredentials?: boolean;
    accountNumber?: string;
    matchKeywords?: string[];
    trackingUrlTemplate?: string;
    sandboxUrlTemplate?: string;
    authHeaderName?: string;
    authPrefix?: string;
  }
): Promise<PublicCarrierView> {
  const rawId = (input.id || "").trim();
  const isNewCustom = !rawId;
  const id = isNewCustom ? slugifyCustomCarrierId(input.name || "carrier") : rawId;
  const isBuiltin = id in BUILTIN_CARRIERS;

  if (!isBuiltin && !id.startsWith("custom:")) {
    throw new Error("Invalid carrier id");
  }

  const key = `${PLATFORM_CARRIER_PREFIX}${id}`;
  const existingRow = await prisma.appSetting.findUnique({ where: { key } });
  const existing = existingRow ? normalizeCarrierRecord(key, existingRow.value) : null;

  const nextApiKey = input.clearCredentials
    ? ""
    : typeof input.apiKey === "string" && input.apiKey.trim().length > 0
      ? input.apiKey.trim()
      : existing?.apiKey ?? "";

  const nextApiSecret = input.clearCredentials
    ? ""
    : typeof input.apiSecret === "string" && input.apiSecret.trim().length > 0
      ? input.apiSecret.trim()
      : existing?.apiSecret ?? "";

  const payload = {
    name: isBuiltin
      ? BUILTIN_CARRIERS[id as BuiltinCarrierId].name
      : (input.name?.trim() || existing?.name || id.slice(7)),
    description: isBuiltin
      ? BUILTIN_CARRIERS[id as BuiltinCarrierId].description
      : (input.description?.trim() ?? existing?.description ?? "Custom REST tracking carrier"),
    enabled: input.enabled !== undefined ? Boolean(input.enabled) : existing?.enabled ?? false,
    sandbox: input.sandbox !== undefined ? Boolean(input.sandbox) : existing?.sandbox ?? true,
    apiKey: nextApiKey,
    apiSecret: nextApiSecret,
    accountNumber: input.accountNumber !== undefined ? input.accountNumber.trim() : existing?.accountNumber ?? "",
    matchKeywords: input.matchKeywords
      ? input.matchKeywords.map((k) => k.trim().toUpperCase()).filter(Boolean)
      : existing?.matchKeywords ?? [],
    trackingUrlTemplate:
      input.trackingUrlTemplate !== undefined ? input.trackingUrlTemplate.trim() : existing?.trackingUrlTemplate ?? "",
    sandboxUrlTemplate:
      input.sandboxUrlTemplate !== undefined ? input.sandboxUrlTemplate.trim() : existing?.sandboxUrlTemplate ?? "",
    authHeaderName:
      input.authHeaderName !== undefined ? input.authHeaderName.trim() : existing?.authHeaderName ?? "Authorization",
    authPrefix: input.authPrefix !== undefined ? input.authPrefix : existing?.authPrefix ?? "Bearer ",
    updatedAt: new Date().toISOString(),
  };

  await prisma.appSetting.upsert({
    where: { key },
    update: { value: JSON.stringify(payload) },
    create: { key, value: JSON.stringify(payload) },
  });

  invalidatePlatformCarriersCache();
  const normalized = normalizeCarrierRecord(key, JSON.stringify(payload))!;
  return toPublicView(normalized);
}

export async function deleteCustomPlatformCarrier(prisma: any, id: string): Promise<boolean> {
  if (!id.startsWith("custom:")) {
    throw new Error("Only custom carriers can be deleted.");
  }
  const key = `${PLATFORM_CARRIER_PREFIX}${id}`;
  const deleted = await prisma.appSetting.deleteMany({ where: { key } });
  invalidatePlatformCarriersCache();
  return deleted.count > 0;
}

// ─── Carrier Detection ───────────────────────────────────────────────────────

export function detectCarrierForShipment(
  shipment: {
    trackingId?: string | null;
    serviceMode?: string | null;
    vendor?: string | null;
    shippingMode?: string | null;
    agency?: string | null;
  },
  carriers: PlatformCarrierConfig[]
): PlatformCarrierConfig | null {
  const combined = [shipment.serviceMode, shipment.vendor, shipment.shippingMode, shipment.agency]
    .filter(Boolean)
    .join(" ")
    .toUpperCase();
  const tracking = (shipment.trackingId || "").trim().replace(/^#/, "").toUpperCase();

  // 1. Custom carriers first so specific overrides (e.g. DPD/Skynet) win
  for (const c of carriers) {
    if (!c.isCustom) continue;
    if (c.matchKeywords.some((kw) => kw && combined.includes(kw.toUpperCase()))) {
      return c;
    }
  }

  // 2. Built-in carrier detection
  const byId = new Map(carriers.map((c) => [c.id, c]));
  if (tracking.startsWith("1Z") && byId.has("ups")) return byId.get("ups")!;
  if (combined.includes("DHL") && byId.has("dhl")) return byId.get("dhl")!;
  if ((combined.includes("FEDEX") || combined.includes("FDX")) && byId.has("fedex")) return byId.get("fedex")!;
  if (combined.includes("UPS") && byId.has("ups")) return byId.get("ups")!;
  if (combined.includes("USPS") && byId.has("usps")) return byId.get("usps")!;
  return null;
}

// ─── OAuth2 & Carrier Adapters ───────────────────────────────────────────────

async function getCachedOAuthToken(
  cacheKey: string,
  fetcher: () => Promise<{ token: string; expiresInSec: number }>
): Promise<string> {
  const hit = oauthTokenCache.get(cacheKey);
  if (hit && hit.expiresAt > Date.now()) return hit.token;
  const fresh = await fetcher();
  oauthTokenCache.set(cacheKey, {
    token: fresh.token,
    expiresAt: Date.now() + Math.max(60_000, fresh.expiresInSec * 1000 - TOKEN_CACHE_BUFFER_MS),
  });
  return fresh.token;
}

function normalizeGenericEvents(rawList: unknown[]): DhlEvent[] {
  const events: DhlEvent[] = [];
  for (const item of rawList) {
    if (!item || typeof item !== "object") continue;
    const ev = item as Record<string, any>;
    const rawTs = ev.timestamp || ev.date || ev.eventTimestamp || ev.eventTime || ev.time || "";
    const dt = rawTs ? new Date(String(rawTs)) : null;
    if (!dt || Number.isNaN(dt.getTime())) continue;

    const desc = String(
      ev.description || ev.eventDescription || ev.statusDescription || ev.eventType || ev.message || ev.status || "Carrier update"
    ).trim();
    const code = typeof ev.statusCode === "string" ? ev.statusCode : typeof ev.eventType === "string" ? ev.eventType : undefined;

    let location = "";
    if (typeof ev.location === "string") {
      location = ev.location.trim();
    } else {
      const addr = ev.location?.address || ev.scanLocation || ev.eventLocation || ev;
      location = [addr?.city || addr?.addressLocality || addr?.eventCity, addr?.stateOrProvinceCode || addr?.eventState, addr?.countryCode || addr?.eventCountry]
        .filter((x): x is string => typeof x === "string" && x.trim().length > 0)
        .join(", ");
    }

    events.push({
      status: mapDhlEventToStage(code, desc),
      timestamp: dt.toISOString(),
      location: location || undefined,
      description: desc,
      dhlStatusCode: code,
    });
  }
  events.sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
  return events;
}

async function fetchFedExTracking(
  trackingNumber: string,
  cfg: PlatformCarrierConfig,
  fetchImpl: typeof fetch
): Promise<DhlFetchResult> {
  if (!cfg.apiKey || !cfg.apiSecret) {
    return { ok: false, status: 400, code: "FEDEX_NOT_CONFIGURED", error: "FedEx API Key and Secret are required." };
  }
  const base = cfg.sandbox ? "https://apis-sandbox.fedex.com" : "https://apis.fedex.com";
  let token: string;
  try {
    token = await getCachedOAuthToken(`fedex:${cfg.sandbox}:${cfg.apiKey}`, async () => {
      const r = await fetchImpl(`${base}/oauth/token`, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          grant_type: "client_credentials",
          client_id: cfg.apiKey,
          client_secret: cfg.apiSecret,
        }),
        signal: AbortSignal.timeout(12_000),
      });
      const j = await r.json().catch(() => null);
      if (!r.ok || !j?.access_token) {
        throw new Error(j?.errors?.[0]?.message || `FedEx auth failed (HTTP ${r.status})`);
      }
      return { token: String(j.access_token), expiresInSec: Number(j.expires_in) || 3500 };
    });
  } catch (err) {
    return { ok: false, status: 401, code: "FEDEX_AUTH_ERROR", error: err instanceof Error ? err.message : "FedEx authentication failed." };
  }

  try {
    const res = await fetchImpl(`${base}/track/v1/trackingnumbers`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        includeDetailedScans: true,
        trackingInfo: [{ trackingNumberInfo: { trackingNumber } }],
      }),
      signal: AbortSignal.timeout(12_000),
    });
    const json = await res.json().catch(() => null);
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        code: res.status === 429 ? "RATE_LIMITED" : "FEDEX_API_ERROR",
        error: json?.errors?.[0]?.message || `FedEx API returned HTTP ${res.status}`,
      };
    }
    const trackResult = json?.output?.completeTrackResults?.[0]?.trackResults?.[0];
    if (!trackResult || trackResult.error) {
      return {
        ok: false,
        status: 404,
        code: "NOT_FOUND",
        error: trackResult?.error?.message || "FedEx has no tracking events yet for this number.",
      };
    }
    const rawEvents = Array.isArray(trackResult.scanEvents) ? trackResult.scanEvents : [];
    const events = normalizeGenericEvents(
      rawEvents.map((e: any) => ({
        timestamp: e.date,
        description: e.eventDescription || e.derivedStatus,
        statusCode: e.derivedStatusCode || e.eventType,
        location: [e.scanLocation?.city, e.scanLocation?.stateOrProvinceCode, e.scanLocation?.countryCode].filter(Boolean).join(", "),
      }))
    );
    return {
      ok: true,
      trackingNumber,
      service: trackResult.serviceDetail?.description ?? "FedEx",
      dhlStatus: trackResult.latestStatusDetail?.description ?? null,
      events,
    };
  } catch (err) {
    return { ok: false, status: 502, code: "NETWORK_ERROR", error: err instanceof Error ? err.message : "Failed to reach FedEx API." };
  }
}

async function fetchUpsTracking(
  trackingNumber: string,
  cfg: PlatformCarrierConfig,
  fetchImpl: typeof fetch
): Promise<DhlFetchResult> {
  if (!cfg.apiKey || !cfg.apiSecret) {
    return { ok: false, status: 400, code: "UPS_NOT_CONFIGURED", error: "UPS Client ID and Client Secret are required." };
  }
  const base = cfg.sandbox ? "https://wwwcie.ups.com" : "https://onlinetools.ups.com";
  let token: string;
  try {
    token = await getCachedOAuthToken(`ups:${cfg.sandbox}:${cfg.apiKey}`, async () => {
      const basic = Buffer.from(`${cfg.apiKey}:${cfg.apiSecret}`).toString("base64");
      const r = await fetchImpl(`${base}/security/v1/oauth/token`, {
        method: "POST",
        headers: {
          Authorization: `Basic ${basic}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: new URLSearchParams({ grant_type: "client_credentials" }),
        signal: AbortSignal.timeout(12_000),
      });
      const j = await r.json().catch(() => null);
      if (!r.ok || !j?.access_token) {
        throw new Error(j?.response?.errors?.[0]?.message || `UPS auth failed (HTTP ${r.status})`);
      }
      return { token: String(j.access_token), expiresInSec: Number(j.expires_in) || 3500 };
    });
  } catch (err) {
    return { ok: false, status: 401, code: "UPS_AUTH_ERROR", error: err instanceof Error ? err.message : "UPS authentication failed." };
  }

  try {
    const res = await fetchImpl(`${base}/api/track/v1/details/${encodeURIComponent(trackingNumber)}`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${token}`,
        transId: `pss-${Date.now()}`,
        transactionSrc: "PSSWWE",
      },
      signal: AbortSignal.timeout(12_000),
    });
    const json = await res.json().catch(() => null);
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        code: res.status === 429 ? "RATE_LIMITED" : "UPS_API_ERROR",
        error: json?.response?.errors?.[0]?.message || `UPS API returned HTTP ${res.status}`,
      };
    }
    const pkg = json?.trackResponse?.shipment?.[0]?.package?.[0];
    if (!pkg) {
      return { ok: false, status: 404, code: "NOT_FOUND", error: "UPS has no tracking data for this number." };
    }
    const rawActivity = Array.isArray(pkg.activity) ? pkg.activity : [];
    const events = normalizeGenericEvents(
      rawActivity.map((a: any) => {
        const d = String(a.date || "");
        const t = String(a.time || "000000");
        const iso = d.length === 8
          ? `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}T${t.slice(0, 2) || "00"}:${t.slice(2, 4) || "00"}:${t.slice(4, 6) || "00"}Z`
          : "";
        const addr = a.location?.address;
        return {
          timestamp: iso,
          description: a.status?.description,
          statusCode: a.status?.type === "D" ? "delivered" : a.status?.type === "M" ? "pre-transit" : "transit",
          location: [addr?.city, addr?.stateProvince, addr?.countryCode].filter(Boolean).join(", "),
        };
      })
    );
    return {
      ok: true,
      trackingNumber,
      service: pkg.service?.description ?? "UPS",
      dhlStatus: pkg.currentStatus?.description ?? null,
      events,
    };
  } catch (err) {
    return { ok: false, status: 502, code: "NETWORK_ERROR", error: err instanceof Error ? err.message : "Failed to reach UPS API." };
  }
}

async function fetchUspsTracking(
  trackingNumber: string,
  cfg: PlatformCarrierConfig,
  fetchImpl: typeof fetch
): Promise<DhlFetchResult> {
  if (!cfg.apiKey || !cfg.apiSecret) {
    return { ok: false, status: 400, code: "USPS_NOT_CONFIGURED", error: "USPS Consumer Key and Secret are required." };
  }
  const base = cfg.sandbox ? "https://apis-tem.usps.com" : "https://apis.usps.com";
  let token: string;
  try {
    token = await getCachedOAuthToken(`usps:${cfg.sandbox}:${cfg.apiKey}`, async () => {
      const r = await fetchImpl(`${base}/oauth2/v3/token`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          grant_type: "client_credentials",
          client_id: cfg.apiKey,
          client_secret: cfg.apiSecret,
        }),
        signal: AbortSignal.timeout(12_000),
      });
      const j = await r.json().catch(() => null);
      if (!r.ok || !j?.access_token) {
        throw new Error(j?.error_description || `USPS auth failed (HTTP ${r.status})`);
      }
      return { token: String(j.access_token), expiresInSec: Number(j.expires_in) || 3500 };
    });
  } catch (err) {
    return { ok: false, status: 401, code: "USPS_AUTH_ERROR", error: err instanceof Error ? err.message : "USPS authentication failed." };
  }

  try {
    const res = await fetchImpl(`${base}/tracking/v3/tracking/${encodeURIComponent(trackingNumber)}?expand=DETAIL`, {
      method: "GET",
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
      signal: AbortSignal.timeout(12_000),
    });
    const json = await res.json().catch(() => null);
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        code: res.status === 429 ? "RATE_LIMITED" : "USPS_API_ERROR",
        error: json?.error?.message || `USPS API returned HTTP ${res.status}`,
      };
    }
    const rawEvents = Array.isArray(json?.trackingEvents) ? json.trackingEvents : [];
    const events = normalizeGenericEvents(rawEvents);
    return {
      ok: true,
      trackingNumber,
      service: json?.mailClass ?? "USPS",
      dhlStatus: json?.status ?? json?.statusCategory ?? null,
      events,
    };
  } catch (err) {
    return { ok: false, status: 502, code: "NETWORK_ERROR", error: err instanceof Error ? err.message : "Failed to reach USPS API." };
  }
}

async function fetchCustomCarrierTracking(
  trackingNumber: string,
  cfg: PlatformCarrierConfig,
  fetchImpl: typeof fetch
): Promise<DhlFetchResult> {
  const tpl = (cfg.sandbox && cfg.sandboxUrlTemplate ? cfg.sandboxUrlTemplate : cfg.trackingUrlTemplate).trim();
  if (!tpl) {
    return { ok: false, status: 400, code: "CUSTOM_NOT_CONFIGURED", error: `Tracking URL template is missing for ${cfg.name}.` };
  }
  const url = tpl.includes("{trackingNumber}")
    ? tpl.replace(/\{trackingNumber\}/g, encodeURIComponent(trackingNumber))
    : `${tpl}${tpl.includes("?") ? "&" : "?"}trackingNumber=${encodeURIComponent(trackingNumber)}`;

  const headers: Record<string, string> = { Accept: "application/json" };
  if (cfg.apiKey && cfg.authHeaderName) {
    headers[cfg.authHeaderName] = `${cfg.authPrefix ?? ""}${cfg.apiKey}`;
  }

  try {
    const res = await fetchImpl(url, { method: "GET", headers, signal: AbortSignal.timeout(12_000) });
    const json = await res.json().catch(() => null);
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        code: res.status === 401 || res.status === 403 ? "AUTH_ERROR" : res.status === 429 ? "RATE_LIMITED" : "API_ERROR",
        error: json?.error?.message || json?.message || `${cfg.name} API returned HTTP ${res.status}`,
      };
    }

    const rawEvents: unknown[] =
      (Array.isArray(json?.events) && json.events) ||
      (Array.isArray(json?.trackingEvents) && json.trackingEvents) ||
      (Array.isArray(json?.scans) && json.scans) ||
      (Array.isArray(json?.history) && json.history) ||
      (Array.isArray(json?.data?.events) && json.data.events) ||
      (Array.isArray(json?.shipments?.[0]?.events) && json.shipments[0].events) ||
      [];

    const events = normalizeGenericEvents(rawEvents);
    return {
      ok: true,
      trackingNumber,
      service: cfg.name,
      dhlStatus: events[events.length - 1]?.description ?? json?.status ?? null,
      events,
    };
  } catch (err) {
    return { ok: false, status: 502, code: "NETWORK_ERROR", error: err instanceof Error ? err.message : `Failed to reach ${cfg.name} API.` };
  }
}

export async function fetchCarrierTracking(
  cfg: PlatformCarrierConfig,
  trackingNumber: string,
  fetchImpl: typeof fetch = fetch
): Promise<DhlFetchResult> {
  const clean = (trackingNumber || "").trim().replace(/^#/, "");
  if (!clean) {
    return { ok: false, status: 400, code: "INVALID_TRACKING_NUMBER", error: "Tracking number is required." };
  }
  if (cfg.id === "dhl") return fetchDhlTracking(clean, cfg.apiKey, fetchImpl, cfg.sandbox);
  if (cfg.id === "fedex") return fetchFedExTracking(clean, cfg, fetchImpl);
  if (cfg.id === "ups") return fetchUpsTracking(clean, cfg, fetchImpl);
  if (cfg.id === "usps") return fetchUspsTracking(clean, cfg, fetchImpl);
  return fetchCustomCarrierTracking(clean, cfg, fetchImpl);
}

export async function testCarrierConnection(
  cfg: PlatformCarrierConfig,
  sampleTrackingNumber?: string,
  fetchImpl: typeof fetch = fetch
): Promise<{ ok: boolean; message: string; result?: DhlFetchResult }> {
  if (sampleTrackingNumber?.trim()) {
    const result = await fetchCarrierTracking(cfg, sampleTrackingNumber.trim(), fetchImpl);
    return {
      ok: result.ok,
      message: result.ok
        ? `Connected to ${cfg.name} — retrieved ${result.events.length} event(s).`
        : result.error,
      result,
    };
  }

  if (cfg.id === "dhl") {
    const probe = await fetchDhlTracking("0000000000", cfg.apiKey, fetchImpl, cfg.sandbox);
    if (probe.ok || probe.code === "DHL_NOT_FOUND") {
      return { ok: true, message: `Connected to DHL (${cfg.sandbox ? "Sandbox" : "Production"}) — API key accepted.` };
    }
    return { ok: false, message: probe.error, result: probe };
  }

  if (cfg.id === "fedex" || cfg.id === "ups" || cfg.id === "usps") {
    const probe = await fetchCarrierTracking(cfg, "0000000000", fetchImpl);
    if (probe.ok || probe.code === "NOT_FOUND" || probe.status === 400 || probe.status === 404) {
      return { ok: true, message: `Authenticated with ${cfg.name} (${cfg.sandbox ? "Sandbox" : "Production"}) successfully.` };
    }
    return { ok: false, message: probe.error, result: probe };
  }

  if (!cfg.trackingUrlTemplate.trim()) {
    return { ok: false, message: "Enter a Tracking URL Template to test this custom carrier." };
  }
  return { ok: true, message: `${cfg.name} configuration looks valid. Enter a real AWB to verify the live response.` };
}

// ─── Sync Helpers ────────────────────────────────────────────────────────────

export async function syncShipmentWithPlatformCarrier(
  prisma: any,
  organizationId: number,
  shipmentId: number,
  opts?: { fetchImpl?: typeof fetch; preloadedShipment?: any; carriers?: PlatformCarrierConfig[] }
) {
  const shipment =
    opts?.preloadedShipment ??
    (await prisma.shipment.findFirst({
      where: { id: shipmentId, organizationId },
      select: {
        id: true,
        organizationId: true,
        trackingId: true,
        serviceMode: true,
        vendor: true,
        shippingMode: true,
        agency: true,
        trackingStatus: true,
        deliveryStatus: true,
        trackingStatusHistory: true,
      },
    }));

  if (!shipment) {
    return { ok: false as const, status: 404, code: "SHIPMENT_NOT_FOUND", error: "Shipment not found." };
  }
  const trackingId = (shipment.trackingId || "").trim();
  if (!trackingId) {
    return { ok: false as const, status: 400, code: "NO_TRACKING_ID", error: "Shipment has no tracking ID." };
  }

  const carriers = opts?.carriers ?? (await getPlatformCarriersCached(prisma));
  const carrier = detectCarrierForShipment(shipment, carriers);
  if (!carrier) {
    return {
      ok: false as const,
      status: 400,
      code: "CARRIER_NOT_SUPPORTED",
      error: "No matching platform carrier integration found for this shipment.",
    };
  }
  if (!carrier.enabled || !toPublicView(carrier).configured) {
    return {
      ok: false as const,
      status: 400,
      code: "CARRIER_NOT_ENABLED",
      error: `${carrier.name} tracking integration is not enabled yet. Super Admin can configure it under SaaS Admin → Carriers.`,
    };
  }

  const fetched = await fetchCarrierTracking(carrier, trackingId, opts?.fetchImpl);
  if (!fetched.ok) return fetched;

  const existing = parseTrackingHistory(shipment.trackingStatusHistory);
  const { merged, addedCount, latestStatus } = mergeDhlEventsIntoHistory(existing, fetched.events);

  if (addedCount > 0 || latestStatus !== shipment.trackingStatus) {
    await prisma.shipment.update({
      where: { id: shipment.id },
      data: {
        trackingStatusHistory: merged as unknown as object,
        trackingStatus: latestStatus,
        ...(latestStatus === "Delivered" ? { deliveryStatus: "Delivered" } : {}),
      } as Record<string, unknown>,
    });
  }

  return {
    ok: true as const,
    carrierId: carrier.id,
    carrierName: carrier.name,
    shipmentId: shipment.id,
    trackingId,
    addedEvents: addedCount,
    totalEvents: merged.length,
    latestStatus,
    trackingStatusHistory: merged,
  };
}

/**
 * Best-effort auto-sync when a customer views a shipment on /tracking, /embed/track, or /api/v1/tracking.
 * Throttled 30 min per shipment and bounded to 4s so customer reads never stall or fail.
 */
export async function maybeAutoSyncShipmentOnRead(
  prisma: any,
  shipment: {
    id: number;
    organizationId: number;
    trackingId?: string | null;
    serviceMode?: string | null;
    vendor?: string | null;
    shippingMode?: string | null;
    agency?: string | null;
    trackingStatus?: string | null;
    deliveryStatus?: string | null;
    trackingStatusHistory?: unknown;
    shipmentDate?: Date | string | null;
  }
): Promise<{ trackingStatus: string; deliveryStatus?: string; trackingStatusHistory: unknown[] } | null> {
  try {
    if (!shipment.id || !shipment.trackingId?.trim()) return null;
    if (shipment.trackingStatus === "Delivered" || shipment.deliveryStatus === "Delivered") return null;

    if (shipment.shipmentDate) {
      const ageMs = Date.now() - new Date(shipment.shipmentDate).getTime();
      if (Number.isFinite(ageMs) && ageMs > 60 * 24 * 60 * 60 * 1000) return null;
    }

    const lastTry = autoSyncThrottle.get(shipment.id);
    if (lastTry && Date.now() - lastTry < AUTO_SYNC_THROTTLE_MS) return null;

    const carriers = await getPlatformCarriersCached(prisma);
    const carrier = detectCarrierForShipment(shipment, carriers);
    if (!carrier || !carrier.enabled || !toPublicView(carrier).configured) return null;

    if (autoSyncThrottle.size >= AUTO_SYNC_MAX_ENTRIES) {
      autoSyncThrottle.clear();
    }
    autoSyncThrottle.set(shipment.id, Date.now());

    const timer = new Promise<null>((resolve) => setTimeout(() => resolve(null), 4_000));
    const sync = syncShipmentWithPlatformCarrier(prisma, shipment.organizationId, shipment.id, {
      preloadedShipment: shipment,
      carriers,
    });
    const res = await Promise.race([sync, timer]);
    if (!res || !res.ok) return null;

    return {
      trackingStatus: res.latestStatus,
      ...(res.latestStatus === "Delivered" ? { deliveryStatus: "Delivered" } : {}),
      trackingStatusHistory: res.trackingStatusHistory,
    };
  } catch {
    return null;
  }
}

export async function syncActiveShipmentsAllCarriers(
  prisma: any,
  opts?: { limitPerCarrier?: number; organizationId?: number; fetchImpl?: typeof fetch }
) {
  const carriers = await getPlatformCarriersCached(prisma);
  const enabledCarriers = carriers.filter((c) => c.enabled && toPublicView(c).configured);
  if (enabledCarriers.length === 0) {
    return { ok: true as const, carriersEnabled: 0, checked: 0, updated: 0, delivered: 0, failed: 0, byCarrier: {} };
  }

  const limitPerCarrier = Math.min(50, Math.max(1, opts?.limitPerCarrier ?? 25));
  const since = new Date(Date.now() - 45 * 24 * 60 * 60 * 1000);

  const candidates = await prisma.shipment.findMany({
    where: {
      ...(opts?.organizationId ? { organizationId: opts.organizationId } : {}),
      shipmentDate: { gte: since },
      trackingId: { not: null },
      NOT: [{ trackingStatus: "Delivered" }, { deliveryStatus: "Delivered" }],
    },
    select: {
      id: true,
      organizationId: true,
      trackingId: true,
      serviceMode: true,
      vendor: true,
      shippingMode: true,
      agency: true,
      trackingStatus: true,
      deliveryStatus: true,
      trackingStatusHistory: true,
    },
    orderBy: { shipmentDate: "desc" },
    take: 400,
  });

  const buckets = new Map<string, any[]>();
  for (const s of candidates) {
    if (!String(s.trackingId || "").trim()) continue;
    const matched = detectCarrierForShipment(s, enabledCarriers);
    if (!matched) continue;
    const list = buckets.get(matched.id) ?? [];
    if (list.length < limitPerCarrier) {
      list.push(s);
      buckets.set(matched.id, list);
    }
  }

  let checked = 0;
  let updated = 0;
  let delivered = 0;
  let failed = 0;
  const byCarrier: Record<string, { checked: number; updated: number; delivered: number; failed: number }> = {};

  for (const carrier of enabledCarriers) {
    const list = buckets.get(carrier.id) ?? [];
    const stats = { checked: 0, updated: 0, delivered: 0, failed: 0 };
    for (const s of list) {
      const res = await syncShipmentWithPlatformCarrier(prisma, s.organizationId, s.id, {
        preloadedShipment: s,
        carriers: [carrier],
        fetchImpl: opts?.fetchImpl,
      });
      stats.checked++;
      checked++;
      if (!res.ok) {
        stats.failed++;
        failed++;
        if (res.code === "RATE_LIMITED" || res.code === "DHL_RATE_LIMITED" || res.code.includes("AUTH_ERROR")) {
          break;
        }
        continue;
      }
      if (res.addedEvents > 0) {
        stats.updated++;
        updated++;
      }
      if (res.latestStatus === "Delivered") {
        stats.delivered++;
        delivered++;
      }
    }
    byCarrier[carrier.id] = stats;
  }

  return {
    ok: true as const,
    carriersEnabled: enabledCarriers.length,
    checked,
    updated,
    delivered,
    failed,
    byCarrier,
  };
}
