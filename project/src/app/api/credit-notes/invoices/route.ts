import { createHandler } from "@/lib/api/handler";
import { searchNoteDocs } from "@/lib/accounts/notesService";

export const GET = createHandler(
  { permission: "view_revenue", errorMessage: "Failed to fetch invoices" },
  ({ session, searchParams }) => searchNoteDocs("credit", session, searchParams)
);
