import { maybeAutoSyncShipmentOnRead } from "@/lib/carriers/carrierRegistry";

export const MAX_BATCH_TRACKING_NUMBERS = 100;

/** Strict allowlist — never exposes accounting, cost, profit, vendor rate, or address fields. */
export const SHIPMENT_PUBLIC_SELECT = {
  trackingId: true,
  invoiceNumber: true,
  referenceNumber: true,
  office: true,
  agency: true,
  destination: true,
  deliveryStatus: true,
  trackingStatus: true,
  trackingStatusHistory: true,
  shippingMode: true,
  serviceMode: true,
  packaging: true,
  shipmentDate: true,
  deliveryTime: true,
  weight: true,
  totalWeight: true,
  amount: true,
  totalPackages: true,
  packages: true,
  packageDescription: true,
  recipientName: true,
} as const;

export interface PublicTrackingEvent {
  status: string;
  timestamp: string;
  location: string | null;
  description: string;
}

export interface PublicTrackingShipment {
  trackingNumber: string | null;
  invoiceNumber: string | null;
  referenceNumber: string | null;
  status: string;
  deliveryStatus: string | null;
  origin: string | null;
  destination: string;
  serviceMode: string | null;
  shippingMode: string | null;
  packaging: string | null;
  weightKg: number;
  pieces: number;
  packageDescription: string | null;
  shippedAt: string;
  estimatedDelivery: string | null;
  recipient: {
    name: string | null;
    city: string | null;
    country: string | null;
  } | null;
  events: PublicTrackingEvent[];
}

type RecipientSummary = {
  CompanyName?: string | null;
  PersonName?: string | null;
  City?: string | null;
  Country?: string | null;
} | null;

function parseEvents(raw: unknown): PublicTrackingEvent[] {
  if (!Array.isArray(raw)) return [];
  const events: PublicTrackingEvent[] = [];
  for (const e of raw) {
    if (!e || typeof e !== "object") continue;
    const rec = e as Record<string, unknown>;
    if (typeof rec.status !== "string" || typeof rec.timestamp !== "string") continue;
    const loc = typeof rec.location === "string" ? rec.location.trim() : "";
    events.push({
      status: rec.status,
      timestamp: rec.timestamp,
      location: loc || null,
      description: typeof rec.description === "string" ? rec.description : "",
    });
  }
  events.sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
  return events;
}

function computePieces(shipment: any): number {
  let totalPieces = 0;
  if (shipment.packages) {
    try {
      const pkgs = typeof shipment.packages === "string" ? JSON.parse(shipment.packages) : shipment.packages;
      if (Array.isArray(pkgs)) {
        totalPieces = pkgs.reduce(
          (sum: number, p: { amount?: unknown; pieces?: unknown; quantity?: unknown }) =>
            sum + (Number(p?.amount ?? p?.pieces ?? p?.quantity) || 1),
          0
        );
      }
    } catch {
      // ignore malformed package JSON
    }
  }
  if (totalPieces <= 0) {
    totalPieces = Number(shipment.totalPackages) || Number(shipment.amount) || 1;
  }
  return totalPieces;
}

export function formatPublicTrackingShipment(
  shipment: any,
  recipient: RecipientSummary = null
): PublicTrackingShipment {
  const events = parseEvents(shipment.trackingStatusHistory);
  const shippedDate = shipment.shipmentDate instanceof Date
    ? shipment.shipmentDate
    : new Date(shipment.shipmentDate);
  const origin =
    events.find((e) => e.location)?.location ||
    shipment.office ||
    shipment.agency ||
    null;

  return {
    trackingNumber: shipment.trackingId ?? null,
    invoiceNumber: shipment.invoiceNumber ?? null,
    referenceNumber: shipment.referenceNumber || null,
    status: shipment.trackingStatus || shipment.deliveryStatus || "Booked",
    deliveryStatus: shipment.deliveryStatus ?? null,
    origin,
    destination: shipment.destination ?? "",
    serviceMode: shipment.serviceMode ?? null,
    shippingMode: shipment.shippingMode ?? null,
    packaging: shipment.packaging ?? null,
    weightKg: Number(shipment.totalWeight || shipment.weight) || 0,
    pieces: computePieces(shipment),
    packageDescription: shipment.packageDescription ?? null,
    shippedAt: Number.isNaN(shippedDate.getTime()) ? String(shipment.shipmentDate) : shippedDate.toISOString(),
    estimatedDelivery: shipment.deliveryTime ?? null,
    recipient: recipient
      ? {
          name: recipient.CompanyName || recipient.PersonName || null,
          city: recipient.City || null,
          country: recipient.Country || null,
        }
      : shipment.recipientName
        ? {
            name: String(shipment.recipientName).trim() || null,
            city: null,
            country: shipment.destination || null,
          }
        : null,
    events,
  };
}

export async function lookupSingleTracking(
  db: any,
  organizationId: number,
  rawQuery: string
): Promise<PublicTrackingShipment | null> {
  const q = rawQuery.trim();
  if (!q) return null;

  const shipment = await db.shipment.findFirst({
    where: {
      organizationId,
      OR: [
        { trackingId: { equals: q } },
        { invoiceNumber: { equals: q } },
        { referenceNumber: { equals: q } },
      ],
    },
    select: {
      ...SHIPMENT_PUBLIC_SELECT,
      // Internal-only fields for carrier auto-sync (never returned by formatPublicTrackingShipment).
      id: true,
      organizationId: true,
      vendor: true,
    },
  });
  if (!shipment) return null;

  const rName = shipment.recipientName ? String(shipment.recipientName).trim() : "";
  const [recipient, carrierUpdate] = await Promise.all([
    rName
      ? db.recipients.findFirst({
          where: {
            organizationId,
            OR: [{ CompanyName: { equals: rName } }, { PersonName: { equals: rName } }],
          },
          select: { CompanyName: true, PersonName: true, City: true, Country: true },
        })
      : Promise.resolve(null),
    shipment.trackingId ? maybeAutoSyncShipmentOnRead(db, shipment) : Promise.resolve(null),
  ]);

  const effectiveShipment = carrierUpdate
    ? {
        ...shipment,
        trackingStatus: carrierUpdate.trackingStatus,
        ...(carrierUpdate.deliveryStatus ? { deliveryStatus: carrierUpdate.deliveryStatus } : {}),
        trackingStatusHistory: carrierUpdate.trackingStatusHistory,
      }
    : shipment;

  return formatPublicTrackingShipment(effectiveShipment, recipient);
}

export async function lookupBatchTracking(
  db: any,
  organizationId: number,
  rawNumbers: string[]
): Promise<{
  found: Array<PublicTrackingShipment & { query: string }>;
  notFound: string[];
  summary: { requested: number; found: number; notFound: number };
}> {
  const seen = new Set<string>();
  const unique: string[] = [];
  for (const raw of rawNumbers) {
    const t = String(raw ?? "").trim();
    if (!t) continue;
    const key = t.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(t);
  }

  if (unique.length === 0) {
    return { found: [], notFound: [], summary: { requested: 0, found: 0, notFound: 0 } };
  }

  const shipments = await db.shipment.findMany({
    where: {
      organizationId,
      OR: [
        { trackingId: { in: unique } },
        { invoiceNumber: { in: unique } },
        { referenceNumber: { in: unique } },
      ],
    },
    select: SHIPMENT_PUBLIC_SELECT,
  });

  const recipientNames = Array.from(
    new Set(
      shipments
        .map((s: any) => (s.recipientName ? String(s.recipientName).trim() : ""))
        .filter(Boolean)
    )
  ) as string[];

  const recipientMap = new Map<string, RecipientSummary>();
  if (recipientNames.length > 0) {
    const recipients = await db.recipients.findMany({
      where: {
        organizationId,
        OR: [
          { CompanyName: { in: recipientNames } },
          { PersonName: { in: recipientNames } },
        ],
      },
      select: { CompanyName: true, PersonName: true, City: true, Country: true },
    });
    for (const r of recipients) {
      if (r.CompanyName) recipientMap.set(String(r.CompanyName).trim().toLowerCase(), r);
      if (r.PersonName) recipientMap.set(String(r.PersonName).trim().toLowerCase(), r);
    }
  }

  const byKey = new Map<string, any>();
  for (const s of shipments) {
    for (const candidate of [s.trackingId, s.invoiceNumber, s.referenceNumber]) {
      const k = candidate ? String(candidate).trim().toLowerCase() : "";
      if (k && !byKey.has(k)) byKey.set(k, s);
    }
  }

  const found: Array<PublicTrackingShipment & { query: string }> = [];
  const notFound: string[] = [];

  for (const q of unique) {
    const match = byKey.get(q.toLowerCase());
    if (!match) {
      notFound.push(q);
      continue;
    }
    const rName = match.recipientName ? String(match.recipientName).trim().toLowerCase() : "";
    const rec = rName ? recipientMap.get(rName) ?? null : null;
    found.push({ query: q, ...formatPublicTrackingShipment(match, rec) });
  }

  return {
    found,
    notFound,
    summary: { requested: unique.length, found: found.length, notFound: notFound.length },
  };
}
