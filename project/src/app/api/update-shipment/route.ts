import { createHandler, ok } from "@/lib/api/handler";
import { updateShipmentWithLedger } from "@/lib/shipments/shipmentService";

const handleUpdate = createHandler(
  {
    permission: "edit_shipment",
    errorMessage: "Failed to update shipment and related invoices",
  },
  async ({ req, session }) => {
    const body = await req.json();
    const { shipment, calculation } = await updateShipmentWithLedger(session, body);

    return ok({
      success: true,
      shipment,
      calculation,
      message: "Shipment, invoices, transactions, balances, and journal entries updated successfully",
    });
  }
);

export const PUT = handleUpdate;
export const PATCH = handleUpdate;
