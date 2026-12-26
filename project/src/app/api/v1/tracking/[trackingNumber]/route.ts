import { prisma } from "@/lib/prisma";
import { authenticateApiKey, v1Error, v1Json, v1Options } from "@/lib/api/apiKeys";
import { lookupSingleTracking } from "@/lib/api/trackingV1";

export const dynamic = "force-dynamic";

export function OPTIONS() {
  return v1Options();
}

export async function GET(
  req: Request,
  routeCtx: { params: Promise<{ trackingNumber: string }> }
) {
  const auth = await authenticateApiKey(req, { requiredScope: "tracking:read" });
  if (!auth.ok) return auth.response;

  const { trackingNumber: raw } = await routeCtx.params;
  let trackingNumber = "";
  try {
    trackingNumber = decodeURIComponent(raw ?? "").trim();
  } catch {
    trackingNumber = String(raw ?? "").trim();
  }

  if (!trackingNumber) {
    return v1Error(400, "INVALID_TRACKING_NUMBER", "Tracking number is required.", auth.rateHeaders);
  }

  try {
    const data = await lookupSingleTracking(prisma, auth.organization.id, trackingNumber);
    if (!data) {
      return v1Error(
        404,
        "SHIPMENT_NOT_FOUND",
        "No shipment found for this tracking number.",
        auth.rateHeaders
      );
    }

    return v1Json(
      {
        success: true,
        data,
        organization: {
          name: auth.organization.name,
          logoUrl: auth.organization.logoUrl,
        },
      },
      200,
      { ...auth.rateHeaders, "Cache-Control": "private, max-age=15" }
    );
  } catch (err) {
    console.error("[api/v1/tracking] lookup error:", err);
    return v1Error(500, "INTERNAL_ERROR", "Unable to retrieve tracking details.", auth.rateHeaders);
  }
}
