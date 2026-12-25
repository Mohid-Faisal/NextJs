import { createHandler, ok } from "@/lib/api/handler";
import { fixDuplicatePaymentReferences } from "@/lib/accounts/paymentsService";

export const POST = createHandler(
  { permission: "manage_billing", errorMessage: "Failed to fix duplicate references." },
  async ({ session }) => ok(await fixDuplicatePaymentReferences(session))
);
