import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { isSuperAdmin } from "@/lib/core/auth";
import { fail, ok, withMarketplaceAuth } from "@/lib/api/handler";
import {
  escapeHtml,
  invalidateMarketplaceCache,
  parseMarketplaceBody,
  renderMarketplaceEmail,
  sendMarketplaceNotification,
  snapshotForContext,
} from "@/lib/marketplace/store";
import { getShipmentStageLabel, type JourneyEvent } from "@/lib/marketplace/types";
import { absoluteUrl } from "@/lib/seo";
import {
  assertTransition,
  isValidState,
  MARKETPLACE_FULFILLMENT_STAGE_MACHINE,
} from "@/lib/stateMachines";

const journeySchema = z.object({
  shipmentStage: z.enum([
    "AWARDED", "BOOKING_CONFIRMED", "PICKED_UP", "CUSTOMS_EXPORT",
    "IN_TRANSIT", "CUSTOMS_IMPORT", "OUT_FOR_DELIVERY", "DELIVERED",
  ]),
  trackingReference: z.string().trim().max(80).optional().default(""),
  location: z.string().trim().max(120).optional().default(""),
  note: z.string().trim().min(2, "Please include a milestone note.").max(500),
});

export const PATCH = withMarketplaceAuth(
  { parseIdParam: "id", errorMessage: "Unable to update shipment journey right now." },
  async (ctx) => {
    const parsed = await parseMarketplaceBody(ctx.req, journeySchema, "Invalid shipment milestone.");
    if (parsed.error) return parsed.error;

    const inquiry = await prisma.marketplaceInquiry.findUnique({
      where: { id: ctx.id },
      include: { quotes: { include: { vendor: true } } },
    });
    if (!inquiry) return fail("Inquiry not found.", 404);
    if (inquiry.status !== "AWARDED" || !inquiry.awardedQuoteId) {
      return fail("Shipment journey tracking starts once a quote is awarded.", 409);
    }

    const winningQuote = inquiry.quotes.find((q) => q.id === inquiry.awardedQuoteId || q.status === "ACCEPTED");
    const isWinningVendor = Boolean(ctx.activeVendor && winningQuote && ctx.activeVendor.id === winningQuote.vendorId);
    if (!isWinningVendor && !(ctx.session && isSuperAdmin(ctx.session))) {
      return fail("Only the awarded logistics provider can update shipment milestones.", 403);
    }

    if (
      inquiry.shipmentStage &&
      isValidState(MARKETPLACE_FULFILLMENT_STAGE_MACHINE, inquiry.shipmentStage)
    ) {
      assertTransition(
        MARKETPLACE_FULFILLMENT_STAGE_MACHINE,
        inquiry.shipmentStage,
        parsed.data.shipmentStage,
        { allowSelf: true }
      );
    }

    const existingEvents = Array.isArray(inquiry.journeyEvents)
      ? (inquiry.journeyEvents as unknown as JourneyEvent[])
      : [];
    const actorName = isWinningVendor
      ? winningQuote!.vendor.companyName
      : ctx.session?.name || "PSS Operations";
    const nextTrackingRef = parsed.data.trackingReference || inquiry.trackingReference || null;

    await prisma.marketplaceInquiry.update({
      where: { id: ctx.id },
      data: {
        shipmentStage: parsed.data.shipmentStage,
        trackingReference: nextTrackingRef,
        journeyEvents: [
          ...existingEvents,
          {
            stage: parsed.data.shipmentStage,
            location: parsed.data.location || null,
            note: parsed.data.note,
            actorName,
            createdAt: new Date().toISOString(),
          },
        ],
      },
    });

    invalidateMarketplaceCache();
    const stageLabel = getShipmentStageLabel(parsed.data.shipmentStage);
    const manageUrl = `${absoluteUrl("/marketplace")}?rfqId=${inquiry.id}&rfqToken=${encodeURIComponent(inquiry.accessToken)}`;

    await sendMarketplaceNotification({
      to: inquiry.customerEmail,
      subject: `Shipment Update (${inquiry.referenceCode}): ${stageLabel}`,
      html: renderMarketplaceEmail({
        heading: `Shipment Milestone Updated: ${escapeHtml(stageLabel)}`,
        introHtml: `<p><strong>${escapeHtml(actorName)}</strong> posted a new update for <strong>${escapeHtml(inquiry.referenceCode)}</strong> (${escapeHtml(inquiry.originCity)} to ${escapeHtml(inquiry.destinationCity)}).</p>`,
        boxHtml: `<p style="margin:0 0 6px;"><strong>Stage:</strong> ${escapeHtml(stageLabel)}</p>${parsed.data.location ? `<p style="margin:0 0 6px;"><strong>Location:</strong> ${escapeHtml(parsed.data.location)}</p>` : ""}${nextTrackingRef ? `<p style="margin:0 0 6px;"><strong>AWB / BL / Tracking Ref:</strong> ${escapeHtml(nextTrackingRef)}</p>` : ""}<p style="margin:0;"><strong>Update:</strong> ${escapeHtml(parsed.data.note)}</p>`,
        ctas: [{ label: "Track Full Journey on PSS Marketplace", url: manageUrl }],
      }),
      text: `Shipment ${inquiry.referenceCode} is now ${stageLabel}. ${parsed.data.note}${nextTrackingRef ? ` Ref: ${nextTrackingRef}` : ""}. Track at ${manageUrl}`,
    });

    return ok({ success: true, snapshot: await snapshotForContext(ctx) });
  }
);
