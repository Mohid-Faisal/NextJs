import { prisma } from "@/lib/prisma";
import { createHandler, HttpError, ok } from "@/lib/api/handler";
import { orgWhere } from "@/lib/core/tenant";
import { parseDateInputAsLocalDate } from "@/lib/noteFormats";
import {
  getLatestTrackingStatus,
  parseTrackingHistory,
  TRACKING_STATUSES,
  type TrackingHistoryEntry,
} from "@/lib/shipments/shipmentService";
import {
  canTransition,
  getAllowedTransitions,
  isValidState,
  TRACKING_STATUS_MACHINE,
} from "@/lib/stateMachines";

export type { TrackingHistoryEntry };

function assertValidStatus(status: unknown): string {
  if (!status || typeof status !== "string") {
    throw new HttpError(400, "status is required");
  }
  if (!TRACKING_STATUSES.includes(status as (typeof TRACKING_STATUSES)[number])) {
    throw new HttpError(400, `status must be one of: ${TRACKING_STATUSES.join(", ")}`);
  }
  return status;
}

function buildEntry(
  status: string,
  timestamp: string | undefined,
  fallbackDate: Date,
  description?: unknown,
  location?: unknown
): TrackingHistoryEntry {
  const occurredAt = timestamp ? parseDateInputAsLocalDate(timestamp) : fallbackDate;
  if (Number.isNaN(occurredAt.getTime())) {
    throw new HttpError(400, "Invalid timestamp");
  }
  return {
    status,
    timestamp: occurredAt.toISOString(),
    description: typeof description === "string" ? description : "",
    location: typeof location === "string" ? location.trim() || undefined : undefined,
  };
}

async function loadShipmentHistory(session: Parameters<typeof orgWhere>[0], id: number) {
  const shipment = await prisma.shipment.findFirst({
    where: orgWhere(session, { id }),
    select: { trackingStatusHistory: true },
  });
  if (!shipment) throw new HttpError(404, "Shipment not found");
  return parseTrackingHistory(shipment.trackingStatusHistory);
}

export const GET = createHandler(
  { permission: "view_shipments", parseIdParam: "id", errorMessage: "Failed to fetch tracking history" },
  async ({ session, id }) => {
    const history = await loadShipmentHistory(session, id);
    const sorted = [...history].sort(
      (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
    );
    return ok({ success: true, history: sorted });
  }
);

export const PATCH = createHandler(
  { permission: "update_status", parseIdParam: "id", errorMessage: "Failed to update tracking status" },
  async ({ req, session, id }) => {
    const body = (await req.json()) as Record<string, unknown>;
    const status = assertValidStatus(body.status);
    const existing = await loadShipmentHistory(session, id);
    const latest = getLatestTrackingStatus(existing);
    if (
      latest &&
      isValidState(TRACKING_STATUS_MACHINE, latest) &&
      !canTransition(TRACKING_STATUS_MACHINE, latest, status, { allowSelf: true })
    ) {
      const allowed = getAllowedTransitions(TRACKING_STATUS_MACHINE, latest);
      throw new HttpError(
        409,
        `Invalid TrackingStatus transition: "${latest}" -> "${status}". Allowed: ${allowed.length > 0 ? allowed.join(", ") : "none (terminal state)"}.`
      );
    }
    const entry = buildEntry(
      status,
      typeof body.timestamp === "string" ? body.timestamp : undefined,
      new Date(),
      body.description,
      body.location
    );
    const nextHistory = [...existing, entry];

    await prisma.shipment.update({
      where: { id },
      data: {
        trackingStatusHistory: nextHistory as unknown as object,
        trackingStatus: status,
      } as Record<string, unknown>,
    });

    return ok({ success: true, history: nextHistory });
  }
);

export const PUT = createHandler(
  { permission: "update_status", parseIdParam: "id", errorMessage: "Failed to edit tracking status" },
  async ({ req, session, id }) => {
    const body = (await req.json()) as Record<string, unknown>;
    const { index } = body;
    if (typeof index !== "number" || index < 0) {
      throw new HttpError(400, "Valid index is required");
    }
    const status = assertValidStatus(body.status);
    const existing = await loadShipmentHistory(session, id);
    if (index >= existing.length) throw new HttpError(400, "Index out of range");

    const updated = buildEntry(
      status,
      typeof body.timestamp === "string" ? body.timestamp : undefined,
      new Date(existing[index].timestamp),
      body.description,
      body.location
    );
    const nextHistory = existing.map((e, i) => (i === index ? updated : e));
    const latest = getLatestTrackingStatus(nextHistory);

    await prisma.shipment.update({
      where: { id },
      data: {
        trackingStatusHistory: nextHistory as unknown as object,
        ...(latest != null ? { trackingStatus: latest } : {}),
      } as Record<string, unknown>,
    });

    return ok({ success: true, history: nextHistory });
  }
);

export const DELETE = createHandler(
  { permission: "update_status", parseIdParam: "id", errorMessage: "Failed to delete tracking status" },
  async ({ req, session, id }) => {
    const body = (await req.json()) as { index?: number };
    if (typeof body.index !== "number" || body.index < 0) {
      throw new HttpError(400, "Valid index is required");
    }
    const existing = await loadShipmentHistory(session, id);
    if (body.index >= existing.length) throw new HttpError(400, "Index out of range");

    const nextHistory = existing.filter((_, i) => i !== body.index);
    const latest = getLatestTrackingStatus(nextHistory);

    await prisma.shipment.update({
      where: { id },
      data: {
        trackingStatusHistory: nextHistory as unknown as object,
        trackingStatus: latest ?? null,
      } as Record<string, unknown>,
    });

    return ok({ success: true, history: nextHistory });
  }
);
