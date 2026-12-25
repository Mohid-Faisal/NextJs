import { createHandler } from "@/lib/api/handler";
import { createNote, listNotes } from "@/lib/accounts/notesService";

export const GET = createHandler(
  { permission: "view_revenue", errorMessage: "Failed to fetch credit notes" },
  ({ session, searchParams }) => listNotes("credit", session, searchParams)
);

export const POST = createHandler(
  { permission: "manage_billing", errorMessage: "Failed to create credit note" },
  async ({ req, session }) => createNote("credit", session, await req.json())
);
