import { createHandler } from "@/lib/api/handler";
import { deleteNoteById, getNoteById, updateNoteById } from "@/lib/accounts/notesService";

export const GET = createHandler(
  { permission: "view_revenue", parseIdParam: "id", errorMessage: "Failed to fetch credit note" },
  ({ session, id }) => getNoteById("credit", session, id)
);

export const PUT = createHandler(
  { permission: "manage_billing", parseIdParam: "id", errorMessage: "Failed to update credit note" },
  async ({ req, session, id }) => updateNoteById("credit", session, id, await req.json())
);

export const DELETE = createHandler(
  { permission: "manage_billing", parseIdParam: "id", errorMessage: "Failed to delete credit note" },
  ({ session, id }) => deleteNoteById("credit", session, id)
);
