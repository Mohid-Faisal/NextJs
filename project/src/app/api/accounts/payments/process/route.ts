import { createHandler, ok } from "@/lib/api/handler";
import { processInvoicePayment } from "@/lib/accounts/paymentsService";

export const POST = createHandler(
  { permission: "manage_billing", errorMessage: "Failed to process payment" },
  async ({ req, session }) => ok(await processInvoicePayment(session, req, await req.json()))
);
