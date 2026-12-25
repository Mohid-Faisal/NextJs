import { runSkynetVendorAutoPay } from "@/lib/accounts/skynetVendorAutoPay";
import { createVendorAutoPayHandler } from "@/lib/accounts/paymentsService";

export const runtime = "nodejs";

export const POST = createVendorAutoPayHandler(
  runSkynetVendorAutoPay,
  "Failed to run automatic Skynet payments"
);
