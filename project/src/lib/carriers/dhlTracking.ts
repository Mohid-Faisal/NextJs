import {
  getLatestTrackingStatus,
  parseTrackingHistory,
  type TrackingHistoryEntry,
} from "@/lib/shipments/shipmentService";

export const DHL_SETTING_KEY = "carrier_dhl";
export const DHL_UNIFIED_TRACK_URL = "https://api-eu.dhl.com/track/shipments";
export const DHL_SANDBOX_TRACK_URL = "https://api-test.dhl.com/track/shipments";

export interface DhlSettings {
  apiKey: string;
  enabled: boolean;
  syncLimitPerRun: number;
}

export interface DhlEvent {
  status: string;
  timestamp: string;
  location?: string;
  description: string;
  dhlStatusCode?: string;
}

export type DhlFetchResult =
  | {
      ok: true;
      trackingNumber: string;
      service: string | null;
      dhlStatus: string | null;
      events: DhlEvent[];
    }
  | {
      ok: false;
      status: number;
      code: string;
      error: string;
    };

export function maskSecret(secret: string): string {
  const s = (secret || "").trim();
  if (!s) return "";
  if (s.length <= 8) return "••••";
  return `${s.slice(0, 4)}••••${s.slice(-4)}`;
}

export function isDhlShipment(shipment: {
  serviceMode?: string | null;
  vendor?: string | null;
  shippingMode?: string | null;
  agency?: string | null;
}): boolean {
  const combined = [
    shipment.serviceMode,
    shipment.vendor,
    shipment.shippingMode,
    shipment.agency,
  ]
    .filter(Boolean)
    .join(" ")
    .toUpperCase();
  return combined.includes("DHL");
}

function settingKeyForOrg(organizationId: number): string {
  return `org${organizationId}:${DHL_SETTING_KEY}`;
}

function parseStoredDhl(raw: string | null | undefined): DhlSettings {
  if (!raw) return { apiKey: "", enabled: false, syncLimitPerRun: 25 };
  try {
    const parsed = JSON.parse(raw) as Partial<DhlSettings>;
    const limit = Number(parsed.syncLimitPerRun);
    return {
      apiKey: typeof parsed.apiKey === "string" ? parsed.apiKey.trim() : "",
      enabled: Boolean(parsed.enabled),
      syncLimitPerRun: Number.isFinite(limit) ? Math.min(50, Math.max(1, Math.round(limit))) : 25,
    };
  } catch {
    return { apiKey: "", enabled: false, syncLimitPerRun: 25 };
  }
}

export async function getOrgDhlSettings(prisma: any, organizationId: number) {
  const row = await prisma.appSetting.findUnique({
    where: { key: settingKeyForOrg(organizationId) },
  });
  const stored = parseStoredDhl(row?.value);
  const envKey = (process.env.DHL_API_KEY || "").trim();
  const effectiveApiKey = stored.apiKey || envKey;
  const usingEnvFallback = !stored.apiKey && Boolean(envKey);
  return {
    ...stored,
    effectiveApiKey,
    usingEnvFallback,
    configured: Boolean(effectiveApiKey),
    maskedKey: maskSecret(effectiveApiKey),
  };
}

export async function saveOrgDhlSettings(
  prisma: any,
  organizationId: number,
  patch: { apiKey?: string; clearKey?: boolean; enabled?: boolean; syncLimitPerRun?: number }
) {
  const key = settingKeyForOrg(organizationId);
  const existingRow = await prisma.appSetting.findUnique({ where: { key } });
  const existing = parseStoredDhl(existingRow?.value);

  const nextApiKey = patch.clearKey
    ? ""
    : typeof patch.apiKey === "string" && patch.apiKey.trim().length > 0
      ? patch.apiKey.trim()
      : existing.apiKey;

  const next: DhlSettings = {
    apiKey: nextApiKey,
    enabled: patch.enabled !== undefined ? Boolean(patch.enabled) : existing.enabled,
    syncLimitPerRun:
      patch.syncLimitPerRun !== undefined && Number.isFinite(Number(patch.syncLimitPerRun))
        ? Math.min(50, Math.max(1, Math.round(Number(patch.syncLimitPerRun))))
        : existing.syncLimitPerRun,
  };

  await prisma.appSetting.upsert({
    where: { key },
    update: { value: JSON.stringify(next) },
    create: { key, value: JSON.stringify(next) },
  });

  return getOrgDhlSettings(prisma, organizationId);
}

/** Maps a DHL Unified Tracking event onto our 6 standard TRACKING_STATUSES. */
export function mapDhlEventToStage(
  statusCode: string | undefined,
  description: string | undefined
): string {
  const code = (statusCode || "").toLowerCase().trim();
  const desc = (description || "").toLowerCase().trim();

  if (code === "delivered" || desc.includes("delivered")) {
    return "Delivered";
  }
  if (desc.includes("out for delivery") || desc.includes("with delivery courier")) {
    return "Out for Delivery";
  }
  if (
    desc.includes("arrived at dhl delivery facility") ||
    desc.includes("arrived at delivery facility") ||
    desc.includes("arrived at destination") ||
    desc.includes("customs clearance completed") ||
    desc.includes("processed at destination")
  ) {
    return "Arrived at Destination";
  }
  if (desc.includes("picked up") || desc.includes("shipment picked up") || desc.includes("collected")) {
    return "Picked Up";
  }
  if (code === "pre-transit" || desc.includes("shipment information received") || desc.includes("label created")) {
    return "Booked";
  }
  return "In Transit";
}

export async function fetchDhlTracking(
  trackingNumber: string,
  apiKey: string,
  fetchImpl: typeof fetch = fetch,
  sandbox = false
): Promise<DhlFetchResult> {
  const clean = (trackingNumber || "").trim().replace(/^#/, "");
  if (!clean) {
    return { ok: false, status: 400, code: "INVALID_TRACKING_NUMBER", error: "Tracking number is required." };
  }
  if (!apiKey || !apiKey.trim()) {
    return {
      ok: false,
      status: 400,
      code: "DHL_NOT_CONFIGURED",
      error: "DHL API key is not configured. Configure it in SaaS Admin → Carriers.",
    };
  }

  const baseUrl = sandbox ? DHL_SANDBOX_TRACK_URL : DHL_UNIFIED_TRACK_URL;
  let res: Response;
  try {
    res = await fetchImpl(
      `${baseUrl}?trackingNumber=${encodeURIComponent(clean)}`,
      {
        method: "GET",
        headers: {
          "DHL-API-Key": apiKey.trim(),
          Accept: "application/json",
        },
        signal: AbortSignal.timeout(12_000),
      }
    );
  } catch (err) {
    return {
      ok: false,
      status: 502,
      code: "DHL_NETWORK_ERROR",
      error: err instanceof Error ? err.message : "Failed to reach DHL tracking API.",
    };
  }

  if (res.status === 401 || res.status === 403) {
    return {
      ok: false,
      status: res.status,
      code: "DHL_AUTH_ERROR",
      error:
        "DHL rejected the API key. In developer.dhl.com, make sure 'Shipment Tracking - Unified' is enabled on your app (DHL eCommerce India / Blue Dart only covers domestic India shipments).",
    };
  }
  if (res.status === 404) {
    return {
      ok: false,
      status: 404,
      code: "DHL_NOT_FOUND",
      error: "DHL has no tracking events yet for this tracking number.",
    };
  }
  if (res.status === 429) {
    return {
      ok: false,
      status: 429,
      code: "DHL_RATE_LIMITED",
      error: "DHL API rate limit reached. Please retry later.",
    };
  }

  const json = await res.json().catch(() => null);
  if (!res.ok) {
    const detail = json?.detail || json?.title || json?.message;
    return {
      ok: false,
      status: res.status,
      code: "DHL_API_ERROR",
      error: typeof detail === "string" && detail.trim() ? detail.trim() : `DHL API returned HTTP ${res.status}`,
    };
  }

  const ship = json?.shipments?.[0];
  if (!ship) {
    return {
      ok: false,
      status: 404,
      code: "DHL_NOT_FOUND",
      error: "DHL returned no shipment data for this tracking number.",
    };
  }

  const rawEvents: unknown[] = Array.isArray(ship.events) ? ship.events : [];
  const events: DhlEvent[] = [];
  for (const item of rawEvents) {
    if (!item || typeof item !== "object") continue;
    const ev = item as Record<string, any>;
    const rawTs = typeof ev.timestamp === "string" ? ev.timestamp : "";
    const parsedTs = rawTs ? new Date(rawTs) : null;
    if (!parsedTs || Number.isNaN(parsedTs.getTime())) continue;

    const desc = typeof ev.description === "string" ? ev.description.trim() : "";
    const addr = ev.location?.address;
    const loc = [addr?.addressLocality, addr?.countryCode]
      .filter((x): x is string => typeof x === "string" && x.trim().length > 0)
      .join(", ");
    const code = typeof ev.statusCode === "string" ? ev.statusCode : undefined;

    events.push({
      status: mapDhlEventToStage(code, desc),
      timestamp: parsedTs.toISOString(),
      location: loc || undefined,
      description: desc || code || "DHL tracking update",
      dhlStatusCode: code,
    });
  }

  events.sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());

  return {
    ok: true,
    trackingNumber: clean,
    service: typeof ship.service === "string" ? ship.service : null,
    dhlStatus:
      typeof ship.status?.description === "string"
        ? ship.status.description
        : typeof ship.status?.statusCode === "string"
          ? ship.status.statusCode
          : null,
    events,
  };
}

function eventFingerprint(e: { status: string; timestamp: string; description?: string }): string {
  const dt = new Date(e.timestamp);
  const minuteKey = Number.isNaN(dt.getTime()) ? e.timestamp : dt.toISOString().slice(0, 16);
  return `${minuteKey}|${(e.status || "").trim().toLowerCase()}|${(e.description || "").trim().toLowerCase()}`;
}

export function mergeDhlEventsIntoHistory(
  existing: TrackingHistoryEntry[],
  dhlEvents: DhlEvent[]
): { merged: TrackingHistoryEntry[]; addedCount: number; latestStatus: string } {
  const seen = new Set(existing.map(eventFingerprint));
  const merged: TrackingHistoryEntry[] = [...existing];
  let addedCount = 0;

  for (const ev of dhlEvents) {
    const entry: TrackingHistoryEntry = {
      status: ev.status,
      timestamp: ev.timestamp,
      location: ev.location,
      description: ev.description,
    };
    const fp = eventFingerprint(entry);
    if (seen.has(fp)) continue;
    seen.add(fp);
    merged.push(entry);
    addedCount++;
  }

  merged.sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
  const latestStatus = getLatestTrackingStatus(merged) || "In Transit";
  return { merged, addedCount, latestStatus };
}

export async function syncShipmentWithDhl(
  prisma: any,
  organizationId: number,
  shipmentId: number,
  opts?: { apiKeyOverride?: string; fetchImpl?: typeof fetch }
) {
  const shipment = await prisma.shipment.findFirst({
    where: { id: shipmentId, organizationId },
    select: {
      id: true,
      trackingId: true,
      serviceMode: true,
      vendor: true,
      shippingMode: true,
      agency: true,
      trackingStatus: true,
      deliveryStatus: true,
      trackingStatusHistory: true,
    },
  });

  if (!shipment) {
    return { ok: false as const, status: 404, code: "SHIPMENT_NOT_FOUND", error: "Shipment not found." };
  }
  const trackingId = (shipment.trackingId || "").trim();
  if (!trackingId) {
    return { ok: false as const, status: 400, code: "NO_TRACKING_ID", error: "Shipment has no tracking ID." };
  }

  const settings = await getOrgDhlSettings(prisma, organizationId);
  const apiKey = opts?.apiKeyOverride?.trim() || settings.effectiveApiKey;
  if (!apiKey) {
    return {
      ok: false as const,
      status: 400,
      code: "DHL_NOT_CONFIGURED",
      error: "DHL API key is not configured. Add it in Configuration → API Keys & Docs → DHL Carrier Sync.",
    };
  }

  const fetched = await fetchDhlTracking(trackingId, apiKey, opts?.fetchImpl);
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
    shipmentId: shipment.id,
    trackingId,
    addedEvents: addedCount,
    totalEvents: merged.length,
    latestStatus,
    dhlStatus: fetched.dhlStatus,
  };
}

export async function syncActiveDhlShipmentsForOrg(
  prisma: any,
  organizationId: number,
  opts?: { limit?: number; fetchImpl?: typeof fetch }
) {
  const settings = await getOrgDhlSettings(prisma, organizationId);
  if (!settings.effectiveApiKey) {
    return {
      ok: false as const,
      status: 400,
      code: "DHL_NOT_CONFIGURED",
      error: "DHL API key is not configured for this organization.",
    };
  }

  const limit = Math.min(50, Math.max(1, opts?.limit ?? settings.syncLimitPerRun ?? 25));
  const since = new Date(Date.now() - 45 * 24 * 60 * 60 * 1000);

  const candidates = await prisma.shipment.findMany({
    where: {
      organizationId,
      shipmentDate: { gte: since },
      trackingId: { not: null },
      NOT: [{ trackingStatus: "Delivered" }, { deliveryStatus: "Delivered" }],
    },
    select: {
      id: true,
      trackingId: true,
      serviceMode: true,
      vendor: true,
      shippingMode: true,
      agency: true,
    },
    orderBy: { shipmentDate: "desc" },
    take: 250,
  });

  const dhlTargets = candidates
    .filter((s: any) => Boolean(String(s.trackingId || "").trim()) && isDhlShipment(s))
    .slice(0, limit);

  let updated = 0;
  let delivered = 0;
  let failed = 0;
  const results: Array<{ shipmentId: number; trackingId: string; status: string; addedEvents?: number; error?: string }> = [];

  for (const s of dhlTargets) {
    const res = await syncShipmentWithDhl(prisma, organizationId, s.id, {
      apiKeyOverride: settings.effectiveApiKey,
      fetchImpl: opts?.fetchImpl,
    });
    if (!res.ok) {
      failed++;
      results.push({ shipmentId: s.id, trackingId: s.trackingId, status: res.code, error: res.error });
      if (res.code === "DHL_RATE_LIMITED" || res.code === "DHL_AUTH_ERROR") break;
      continue;
    }
    if (res.addedEvents > 0) updated++;
    if (res.latestStatus === "Delivered") delivered++;
    results.push({
      shipmentId: s.id,
      trackingId: s.trackingId,
      status: res.latestStatus,
      addedEvents: res.addedEvents,
    });
  }

  return {
    ok: true as const,
    checked: results.length,
    updated,
    delivered,
    failed,
    results,
  };
}
