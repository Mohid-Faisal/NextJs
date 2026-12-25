import { createHandler } from "@/lib/api/handler";
import { deleteNoteById, getNoteById, updateNoteById } from "@/lib/accounts/notesService";

export const GET = createHandler(
  { permission: "view_revenue", parseIdParam: "id", errorMessage: "Failed to fetch debit note" },
  ({ session, id }) => getNoteById("debit", session, id)
);

export const PUT = createHandler(
  { permission: "manage_billing", parseIdParam: "id", errorMessage: "Failed to update debit note" },
  async ({ req, session, id }) => updateNoteById("debit", session, id, await req.json())
);

export const DELETE = createHandler(
  { permission: "manage_billing", parseIdParam: "id", errorMessage: "Failed to delete debit note" },
  ({ session, id }) => deleteNoteById("debit", session, id)
);
