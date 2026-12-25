import { createHandler } from "@/lib/api/handler";
import { getPartyTransactions, postPartyTransaction } from "@/lib/accounts/partyLedger";

export const GET = createHandler(
  { permission: "view_revenue", parseIdParam: "id", errorMessage: "Failed to fetch customer transactions" },
  ({ session, id, searchParams }) => getPartyTransactions("customer", session, id, searchParams)
);

export const POST = createHandler(
  { permission: "manage_billing", parseIdParam: "id", errorMessage: "Failed to add transaction" },
  async ({ req, session, id }) => postPartyTransaction("customer", session, id, await req.json())
);
