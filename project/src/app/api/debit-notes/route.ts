import { createHandler } from "@/lib/api/handler";
import { createNote, listNotes } from "@/lib/accounts/notesService";

export const GET = createHandler(
  { permission: "view_revenue", errorMessage: "Failed to fetch debit notes" },
  ({ session, searchParams }) => listNotes("debit", session, searchParams)
);

export const POST = createHandler(
  { permission: "manage_billing", errorMessage: "Failed to create debit note" },
  async ({ req, session }) => createNote("debit", session, await req.json())
);
