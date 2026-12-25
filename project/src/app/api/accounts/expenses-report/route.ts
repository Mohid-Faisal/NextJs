import { createHandler, ok } from "@/lib/api/handler";
import { getExpensesReport } from "@/lib/accounts/reportsService";

export const GET = createHandler(
  { permission: "view_revenue", errorMessage: "Failed to load expenses report" },
  async ({ session, searchParams }) => ok(await getExpensesReport(session, searchParams))
);
