import { createHandler, ok } from "@/lib/api/handler";
import { importBulkPaymentsExcel, readExcelUpload } from "@/lib/accounts/paymentsService";

export const runtime = "nodejs";

export const POST = createHandler(
  { permission: "manage_billing", errorMessage: "Failed to import payments" },
  async ({ req, session }) => {
    const { rows } = await readExcelUpload(req);
    return ok(await importBulkPaymentsExcel(session, rows));
  }
);
