import { createHandler, HttpError, ok, verifyCallerPassword } from "@/lib/api/handler";
import { findOrgPayment } from "@/lib/core/tenant";
import { deletePayment, patchPaymentAmount, updatePayment } from "@/lib/accounts/paymentsService";

export const GET = createHandler(
  { permission: "view_revenue", parseIdParam: "id", errorMessage: "Failed to fetch payment" },
  async ({ session, id }) => {
    const p = await findOrgPayment(session, id);
    if (!p) throw new HttpError(404, "Payment not found", { message: "Payment not found" });
    return ok({
      success: true,
      payment: {
        id: p.id,
        transactionType: p.transactionType,
        category: p.category,
        date: p.date,
        amount: p.amount,
        fromPartyType: p.fromPartyType,
        fromCustomerId: p.fromCustomerId,
        fromCustomer: p.fromCustomer,
        toPartyType: p.toPartyType,
        toVendorId: p.toVendorId,
        toVendor: p.toVendor,
        mode: p.mode,
        reference: p.reference,
        description: p.description,
        invoice: p.invoice,
      },
    });
  }
);

export const PUT = createHandler(
  { permission: "manage_billing", parseIdParam: "id", errorMessage: "Failed to update payment" },
  async ({ req, session, id }) => ok(await updatePayment(session, id, await req.json()))
);

export const PATCH = createHandler(
  { permission: "manage_billing", parseIdParam: "id", errorMessage: "Failed to update payment amount" },
  async ({ req, session, id }) => ok(await patchPaymentAmount(session, id, await req.json()))
);

export const DELETE = createHandler(
  { permission: "manage_billing", parseIdParam: "id", errorMessage: "Internal server error" },
  async ({ req, session, id }) => {
    const body = (await req.json().catch(() => ({}))) as { password?: string };
    if (!body.password) throw new HttpError(400, "Password is required for deletion");
    if (!(await verifyCallerPassword(session.userId, body.password))) {
      throw new HttpError(401, "Incorrect password");
    }
    return ok(await deletePayment(session, id));
  }
);
