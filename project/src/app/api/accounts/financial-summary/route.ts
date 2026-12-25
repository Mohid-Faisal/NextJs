import { createHandler, ok } from "@/lib/api/handler";
import { getFinancialSummary } from "@/lib/accounts/reportsService";

export const GET = createHandler(
  { permission: "manage_billing", errorMessage: "Failed to load financial summary" },
  async ({ session, searchParams }) => ok(await getFinancialSummary(session, searchParams))
);
