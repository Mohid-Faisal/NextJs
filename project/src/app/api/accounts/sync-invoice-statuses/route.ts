import { prisma } from "@/lib/prisma";
import { audit } from "@/lib/audit";
import { createHandler, HttpError, ok } from "@/lib/api/handler";
import { orgWhere } from "@/lib/core/tenant";
import {
  syncAllPartyInvoiceStatuses,
  syncPartyInvoiceStatuses,
} from "@/lib/accounts/invoicePayments";

export const POST = createHandler(
  { permission: "manage_billing", errorMessage: "Failed to sync invoice statuses" },
  async ({ req, session }) => {
    const body = await req.json().catch(() => ({}));
    const rawPartyType = body.partyType ?? "all";
    if (rawPartyType !== "vendor" && rawPartyType !== "customer" && rawPartyType !== "all") {
      throw new HttpError(400, "partyType must be 'vendor', 'customer', or 'all'");
    }
    const partyType: "vendor" | "customer" | "all" = rawPartyType;

    const rawPartyId = body.partyId;
    if (rawPartyId != null && rawPartyId !== "") {
      if (partyType === "all") {
        throw new HttpError(400, "partyType must be 'vendor' or 'customer' when partyId is provided");
      }
      const pid = parseInt(String(rawPartyId), 10);
      if (!Number.isFinite(pid) || pid <= 0) {
        throw new HttpError(400, "Valid partyId is required");
      }

      const party =
        partyType === "vendor"
          ? await prisma.vendors.findFirst({ where: orgWhere(session, { id: pid }), select: { id: true } })
          : await prisma.customers.findFirst({ where: orgWhere(session, { id: pid }), select: { id: true } });
      if (!party) {
        throw new HttpError(404, `${partyType === "vendor" ? "Vendor" : "Customer"} not found`);
      }

      const result = await syncPartyInvoiceStatuses(prisma, session.organizationId, partyType, pid);
      await audit(
        session,
        req,
        "invoice.updated",
        partyType === "vendor" ? "Vendor" : "Customer",
        pid,
        { action: "fifo_sync", ...result }
      );
      return ok({ success: true, ...result });
    }

    const result = await syncAllPartyInvoiceStatuses(prisma, session.organizationId, partyType);
    await audit(
      session,
      req,
      "invoice.updated",
      "Organization",
      session.organizationId,
      {
        action: "fifo_sync_all",
        scope: partyType,
        partiesSynced: result.partiesSynced,
        invoicesUpdated: result.invoicesUpdated,
      }
    );
    return ok({ success: true, ...result });
  }
);
