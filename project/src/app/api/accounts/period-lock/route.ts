import { audit } from "@/lib/audit";
import { createHandler, ok } from "@/lib/api/handler";
import { getAccountingLockDate, setAccountingLockDate } from "@/lib/accounts/accountingGuards";

export const GET = createHandler(
  { permission: "manage_billing", errorMessage: "Failed to load period lock setting" },
  async ({ session }) => {
    const lockDate = await getAccountingLockDate(session.organizationId);
    return ok({ lockDate });
  }
);

export const POST = createHandler(
  { permission: "manage_billing", errorMessage: "Failed to update period lock setting" },
  async ({ req, session }) => {
    const body = await req.json().catch(() => ({}));
    const raw = typeof body.lockDate === "string" ? body.lockDate : null;
    const lockDate = await setAccountingLockDate(session.organizationId, raw);
    await audit(session, req, "period.closed", "AppSetting", `org${session.organizationId}:accounting_lock_date`, {
      lockDate,
    });
    return ok({
      success: true,
      lockDate,
      message: lockDate
        ? `Accounting period locked through ${lockDate}.`
        : "Accounting period lock removed.",
    });
  }
);
