import { prisma } from "@/lib/prisma";
import { authenticateApiKey, v1Error, v1Json, v1Options } from "@/lib/api/apiKeys";
import { lookupBatchTracking, MAX_BATCH_TRACKING_NUMBERS } from "@/lib/api/trackingV1";

export const dynamic = "force-dynamic";

export function OPTIONS() {
  return v1Options();
}

export async function POST(req: Request) {
  const auth = await authenticateApiKey(req, { requiredScope: "tracking:read" });
  if (!auth.ok) return auth.response;

  const body = await req.json().catch(() => null);
  const rawList = body?.trackingNumbers;
  if (!Array.isArray(rawList)) {
    return v1Error(
      400,
      "INVALID_REQUEST",
      "Request body must include a 'trackingNumbers' array of strings.",
      auth.rateHeaders
    );
  }

  const nums = rawList
    .filter((item): item is string => typeof item === "string")
    .map((s) => s.trim())
    .filter(Boolean);

  if (nums.length === 0) {
    return v1Error(
      400,
      "INVALID_REQUEST",
      "Provide at least one non-empty tracking number in 'trackingNumbers'.",
      auth.rateHeaders
    );
  }

  if (nums.length > MAX_BATCH_TRACKING_NUMBERS) {
    return v1Error(
      400,
      "BATCH_LIMIT_EXCEEDED",
      `A maximum of ${MAX_BATCH_TRACKING_NUMBERS} tracking numbers can be queried per batch request.`,
      auth.rateHeaders
    );
  }

  try {
    const result = await lookupBatchTracking(prisma, auth.organization.id, nums);
    return v1Json(
      {
        success: true,
        data: result.found,
        notFound: result.notFound,
        summary: result.summary,
        organization: {
          name: auth.organization.name,
          logoUrl: auth.organization.logoUrl,
        },
      },
      200,
      auth.rateHeaders
    );
  } catch (err) {
    console.error("[api/v1/tracking/batch] lookup error:", err);
    return v1Error(500, "INTERNAL_ERROR", "Unable to retrieve tracking details.", auth.rateHeaders);
  }
}
