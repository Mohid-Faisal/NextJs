import { createHandler, HttpError, ok } from "@/lib/api/handler";
import { updateShipmentWithLedger } from "@/lib/shipments/shipmentService";

export const PATCH = createHandler(
  { permission: "manage_billing", parseIdParam: "id", errorMessage: "Failed to confirm vendor cost" },
  async ({ req, session, id }) => {
    const body = await req.json().catch(() => ({}));
    const cosNum = parseFloat(String(body.cos ?? ""));
    if (!Number.isFinite(cosNum) || cosNum <= 0) {
      throw new HttpError(400, "Please enter a valid positive vendor cost (CoS).");
    }
    const result = await updateShipmentWithLedger(session, {
      id,
      cos: Math.round(cosNum),
      cosPending: false,
      manualRate: true,
    });
    return ok({ success: true, ...result });
  }
);
