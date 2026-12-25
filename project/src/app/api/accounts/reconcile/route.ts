import { createHandler, ok } from "@/lib/api/handler";
import { reconcileInvoiceJournalEntries } from "@/lib/accounts/reconcileInvoiceJournalEntries";

export const POST = createHandler(
  { permission: "manage_billing", errorMessage: "Ledger reconciliation failed" },
  async ({ req, session }) => {
    const body = (await req.json().catch(() => ({}))) as { dateFrom?: string; dateTo?: string };
    const result = await reconcileInvoiceJournalEntries(session, body?.dateFrom, body?.dateTo);
    return ok({
      success: true,
      message: `Reconciliation complete. Created: ${result.created}, Updated: ${result.updated}, Removed: ${result.removed}`,
      ...result,
    });
  }
);
