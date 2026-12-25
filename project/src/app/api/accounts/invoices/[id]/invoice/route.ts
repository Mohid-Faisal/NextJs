import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { createHandler, HttpError } from "@/lib/api/handler";
import { findOrgInvoice } from "@/lib/core/tenant";
import { DEFAULT_INVOICE_FOOTER_NOTE, renderInvoiceHtml } from "@/lib/accounts/invoiceHtml";

export const GET = createHandler(
  { permission: "view_revenue", errorMessage: "Failed to generate invoice" },
  async ({ session, params, searchParams }) => {
    const shipmentId = params.id;
    const invID = searchParams.get("invID");
    const formData = searchParams.get("data");
    if (!invID) throw new HttpError(400, "Invoice ID is required");

    let invoice: any;
    if (formData) {
      try {
        invoice = JSON.parse(formData);
      } catch {
        throw new HttpError(400, "Invalid form data");
      }
    } else {
      invoice = await findOrgInvoice(
        session,
        parseInt(invID, 10),
        { shipmentId: parseInt(shipmentId, 10) },
        { shipment: true, customer: true, vendor: true }
      );
      if (!invoice) {
        throw new HttpError(404, "Invoice not found", { details: { shipmentId, invID } });
      }
    }

    const org = await prisma.organization.findUnique({
      where: { id: session.organizationId },
      select: { logoUrl: true, name: true, slug: true },
    });

    const html = await renderInvoiceHtml({
      invoice,
      org,
      hasFormData: Boolean(formData),
      printParam: searchParams.get("print"),
      supportEmail: searchParams.get("support_email") || "support@psswwe.com",
      supportPhone: searchParams.get("support_phone") || "+92 33 9898 4321",
      supportAddress:
        searchParams.get("support_address") ||
        "Office 1208, 12th Floor, Al Hafeez Heights, Galib Road, Lahore 54660, PK",
      disclaimerFallback: searchParams.get("disclaimer") || DEFAULT_INVOICE_FOOTER_NOTE,
    });

    return new NextResponse(html, { headers: { "Content-Type": "text/html" } });
  }
);
