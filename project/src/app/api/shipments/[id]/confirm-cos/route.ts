import { prisma } from "@/lib/prisma";
import { createHandler, HttpError, ok } from "@/lib/api/handler";
import { orgWhere } from "@/lib/core/tenant";
import { updateShipmentWithLedger } from "@/lib/shipments/shipmentService";
import { canTransition, COS_STATUS_MACHINE, toCosState } from "@/lib/stateMachines";

export const PATCH = createHandler(
  { permission: "manage_billing", parseIdParam: "id", errorMessage: "Failed to confirm vendor cost" },
  async ({ req, session, id }) => {
    const body = await req.json().catch(() => ({}));
    const cosNum = parseFloat(String(body.cos ?? ""));
    if (!Number.isFinite(cosNum) || cosNum <= 0) {
      throw new HttpError(400, "Please enter a valid positive vendor cost (CoS).");
    }
    const existing = await prisma.shipment.findFirst({
      where: orgWhere(session, { id }),
      select: {
        id: true,
        cosPending: true,
        invoices: { where: { profile: "Vendor", status: "Pending Cost" }, select: { id: true }, take: 1 },
      },
    });
    if (!existing) throw new HttpError(404, "Shipment not found");
    const isPending = Boolean(existing.cosPending) || existing.invoices.length > 0;
    if (!canTransition(COS_STATUS_MACHINE, toCosState(isPending), "cost_confirmed")) {
      throw new HttpError(409, "Vendor cost is already confirmed for this shipment.");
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
