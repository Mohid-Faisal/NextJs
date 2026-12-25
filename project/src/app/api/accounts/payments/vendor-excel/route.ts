import { createHandler, HttpError, ok } from "@/lib/api/handler";
import { importVendorPaymentsExcel, readExcelUpload } from "@/lib/accounts/paymentsService";

export const runtime = "nodejs";

export const POST = createHandler(
  { permission: "manage_billing", errorMessage: "Failed to import vendor payments from Excel" },
  async ({ req, session }) => {
    const { formData, rows } = await readExcelUpload(req);
    const vendorId = parseInt(String(formData.get("vendorId") ?? ""), 10);
    if (!Number.isFinite(vendorId)) throw new HttpError(400, "Valid vendorId is required");
    return ok(await importVendorPaymentsExcel(session, vendorId, rows));
  }
);
