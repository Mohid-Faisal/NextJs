import { NextResponse } from "next/server";
import { createHandler, HttpError } from "@/lib/api/handler";
import { renderInvoicePdfWrapperHtml } from "@/lib/accounts/invoiceHtml";

export const GET = createHandler(
  { permission: "view_revenue", errorMessage: "Failed to generate PDF" },
  async ({ params, searchParams }) => {
    const invID = searchParams.get("invID");
    if (!invID) throw new HttpError(400, "Invoice ID is required");

    const queryParams = new URLSearchParams({
      invID,
      data: searchParams.get("data") || "",
      print: "true",
    });
    const invoiceUrl = `/api/accounts/invoices/${params.id}/invoice?${queryParams.toString()}`;
    return new NextResponse(renderInvoicePdfWrapperHtml(invoiceUrl), {
      headers: {
        "Content-Type": "text/html",
        "Content-Disposition": `attachment; filename="Invoice_${invID}.html"`,
      },
    });
  }
);
