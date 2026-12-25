import { createHandler, ok } from "@/lib/api/handler";
import { createInternalPayment, listPayments } from "@/lib/accounts/paymentsService";

export const GET = createHandler(
  { permission: "view_revenue", errorMessage: "Failed to fetch payments" },
  async ({ session, searchParams }) => ok(await listPayments(session, searchParams))
);

export const POST = createHandler(
  { permission: "manage_billing", errorMessage: "Failed to add payment." },
  async ({ req, session }) => ok(await createInternalPayment(session, await req.json()))
);
