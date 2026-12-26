import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { createHandler, fail } from "@/lib/api/handler";
import { verifyTrackingToken } from "@/lib/trackingToken";
import { maybeAutoSyncShipmentOnRead } from "@/lib/carriers/carrierRegistry";

export const dynamic = "force-dynamic";

type TrackingHistoryEntry = { status: string; timestamp: string; description?: string; location?: string };

function parseHistory(raw: unknown): TrackingHistoryEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (e): e is TrackingHistoryEntry =>
      e != null &&
      typeof e === "object" &&
      typeof (e as TrackingHistoryEntry).status === "string" &&
      typeof (e as TrackingHistoryEntry).timestamp === "string"
  );
}

type CachedOrg = { id: number; name: string; slug: string; logoUrl: string | null; status: string };
const ORG_META_TTL_MS = 60 * 1000;
const orgBySlugCache = new Map<string, { data: CachedOrg | null; expiresAt: number }>();
const orgByIdCache = new Map<number, { data: CachedOrg | null; expiresAt: number }>();

async function getOrgBySlug(slug: string): Promise<CachedOrg | null> {
  const hit = orgBySlugCache.get(slug);
  if (hit && hit.expiresAt > Date.now()) return hit.data;
  const data = await prisma.organization.findUnique({
    where: { slug },
    select: { id: true, name: true, slug: true, logoUrl: true, status: true },
  });
  const expiresAt = Date.now() + ORG_META_TTL_MS;
  if (orgBySlugCache.size > 500) orgBySlugCache.clear();
  orgBySlugCache.set(slug, { data, expiresAt });
  if (data) {
    if (orgByIdCache.size > 500) orgByIdCache.clear();
    orgByIdCache.set(data.id, { data, expiresAt });
  }
  return data;
}

async function getOrgById(id: number): Promise<CachedOrg | null> {
  const hit = orgByIdCache.get(id);
  if (hit && hit.expiresAt > Date.now()) return hit.data;
  const data = await prisma.organization.findUnique({
    where: { id },
    select: { id: true, name: true, slug: true, logoUrl: true, status: true },
  });
  const expiresAt = Date.now() + ORG_META_TTL_MS;
  if (orgByIdCache.size > 500) orgByIdCache.clear();
  orgByIdCache.set(id, { data, expiresAt });
  if (data) {
    if (orgBySlugCache.size > 500) orgBySlugCache.clear();
    orgBySlugCache.set(data.slug, { data, expiresAt });
  }
  return data;
}

export const GET = createHandler(
  {
    auth: "none",
    rateLimit: { requests: 30, windowMs: 60 * 1000, key: "track" },
    errorMessage: "An error occurred while tracking. Please try again.",
  },
  async ({ searchParams }) => {
    const orgSlug = searchParams.get("org")?.trim() ?? "";
    const metaOnly = searchParams.get("meta") === "true";

    const scopedOrg = orgSlug ? await getOrgBySlug(orgSlug) : null;

    if (orgSlug && !scopedOrg) {
      return fail("Organization not found", 404);
    }
    if (scopedOrg?.status === "suspended") {
      return fail("This organization's access is suspended. Please contact support.", 403);
    }
    if (metaOnly && scopedOrg) {
      return NextResponse.json(
        {
          success: true,
          organization: {
            id: scopedOrg.id,
            name: scopedOrg.name,
            slug: scopedOrg.slug,
            logoUrl: scopedOrg.logoUrl,
          },
        },
        { headers: { "Cache-Control": "public, max-age=60, s-maxage=300" } }
      );
    }

    const signedToken = searchParams.get("t")?.trim() ?? "";
    const bookingId = (signedToken ? verifyTrackingToken(signedToken) : null) ?? searchParams.get("bookingId")?.trim();
    if (!bookingId) return fail("Booking ID or Tracking ID is required", 400);

    const shipment = await prisma.shipment.findFirst({
      where: {
        ...(scopedOrg ? { organizationId: scopedOrg.id } : {}),
        OR: [
          { invoiceNumber: { equals: bookingId } },
          { trackingId: { equals: bookingId } },
          ...(scopedOrg ? [{ referenceNumber: { equals: bookingId } }] : []),
        ],
      },
      select: {
        id: true, organizationId: true, trackingId: true, invoiceNumber: true, destination: true,
        deliveryStatus: true, trackingStatus: true, trackingStatusHistory: true, shippingMode: true,
        serviceMode: true, vendor: true, agency: true, packaging: true, shipmentDate: true, deliveryTime: true, weight: true,
        totalWeight: true, amount: true, totalPackages: true, packages: true,
        packageDescription: true, recipientName: true,
      },
    });
    if (!shipment) return fail("No shipment found with this booking ID", 404);

    const rSelect = { CompanyName: true, PersonName: true, City: true, Country: true };
    const rName = shipment.recipientName ? String(shipment.recipientName).trim() : "";

    const [org, recipient, carrierUpdate] = await Promise.all([
      scopedOrg ? Promise.resolve(scopedOrg) : getOrgById(shipment.organizationId),
      rName
        ? prisma.recipients
            .findFirst({
              where: { organizationId: shipment.organizationId, OR: [{ CompanyName: { equals: rName } }, { PersonName: { equals: rName } }] },
              select: rSelect,
            })
            .then(
              (exact) =>
                exact ??
                prisma.recipients.findFirst({
                  where: { organizationId: shipment.organizationId, OR: [{ CompanyName: { contains: rName } }, { PersonName: { contains: rName } }] },
                  select: rSelect,
                })
            )
        : Promise.resolve(null),
      shipment.trackingId ? maybeAutoSyncShipmentOnRead(prisma, shipment) : Promise.resolve(null),
    ]);
    if (org?.status === "suspended") {
      return fail("This organization's access is suspended. Please contact support.", 403);
    }

    const effectiveDeliveryStatus = carrierUpdate?.deliveryStatus ?? shipment.deliveryStatus;
    const effectiveTrackingStatus = carrierUpdate?.trackingStatus ?? shipment.trackingStatus;
    const effectiveHistory = carrierUpdate?.trackingStatusHistory ?? shipment.trackingStatusHistory ?? [];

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
      } catch { /* ignore */ }
    }
    if (totalPieces <= 0) totalPieces = Number(shipment.totalPackages) || Number(shipment.amount) || 1;

    return NextResponse.json(
      {
        success: true,
        shipment: {
          id: shipment.id, trackingId: shipment.trackingId, invoiceNumber: shipment.invoiceNumber,
          destination: shipment.destination, deliveryStatus: effectiveDeliveryStatus,
          trackingStatus: effectiveTrackingStatus,
          trackingStatusHistory: parseHistory(effectiveHistory),
          shippingMode: shipment.shippingMode, serviceMode: shipment.serviceMode, packaging: shipment.packaging,
          shipmentDate: shipment.shipmentDate, deliveryTime: shipment.deliveryTime,
          totalWeight: shipment.totalWeight ?? shipment.weight, amount: totalPieces, totalPackages: totalPieces,
          packages: shipment.packages, packageDescription: shipment.packageDescription,
        },
        recipient,
        organization: org ? { name: org.name, logoUrl: org.logoUrl } : null,
      },
      { headers: { "Cache-Control": "public, max-age=30, s-maxage=60, stale-while-revalidate=300" } }
    );
  }
);
