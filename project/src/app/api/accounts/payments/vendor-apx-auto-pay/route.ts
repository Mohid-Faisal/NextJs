import { runApxLogisticsAutoPay } from "@/lib/accounts/skynetVendorAutoPay";
import { createVendorAutoPayHandler } from "@/lib/accounts/paymentsService";

export const runtime = "nodejs";

export const POST = createVendorAutoPayHandler(
  runApxLogisticsAutoPay,
  "Failed to run automatic APX Logistics payments"
);
