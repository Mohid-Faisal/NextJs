import { NextResponse } from "next/server";
import { createHandler } from "@/lib/api/handler";

export const GET = createHandler(
  { permission: "view_revenue", errorMessage: "Failed to redirect to receipt" },
  async ({ req, params }) => NextResponse.redirect(new URL(`/dashboard/receipt/${params.id}`, req.url))
);
