import { createHandler } from "@/lib/api/handler";
import { getPartyTransactions, postPartyTransaction } from "@/lib/accounts/partyLedger";

export const GET = createHandler(
  { permission: "view_revenue", parseIdParam: "id", errorMessage: "Failed to fetch vendor transactions" },
  ({ session, id, searchParams }) => getPartyTransactions("vendor", session, id, searchParams)
);

export const POST = createHandler(
  { permission: "manage_billing", parseIdParam: "id", errorMessage: "Failed to add transaction" },
  async ({ req, session, id }) => postPartyTransaction("vendor", session, id, await req.json())
);
