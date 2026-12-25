import { createHandler, ok } from "@/lib/api/handler";
import { backfillMissingPaymentJournalEntries } from "@/lib/accounts/paymentsService";

export const POST = createHandler(
  { permission: "manage_billing", errorMessage: "Failed to backfill journal entries." },
  async ({ session }) => ok(await backfillMissingPaymentJournalEntries(session))
);
