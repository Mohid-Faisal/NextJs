import { prisma } from "@/lib/prisma";
import { createHandler, HttpError, ok } from "@/lib/api/handler";
import { findOrgChartAccount, orgWhere } from "@/lib/core/tenant";

export const GET = createHandler(
  { permission: "view_revenue", parseIdParam: "id", errorMessage: "Failed to fetch account" },
  async ({ session, id }) => {
    const account = await findOrgChartAccount(session, id);
    if (!account) throw new HttpError(404, "Account not found");
    return ok({ success: true, data: account });
  }
);

export const PUT = createHandler(
  { permission: "manage_billing", parseIdParam: "id", errorMessage: "Failed to update account" },
  async ({ req, session, id }) => {
    const existing = await findOrgChartAccount(session, id);
    if (!existing) throw new HttpError(404, "Account not found");

    const { accountName, category, type, debitRule, creditRule, description, isActive } = await req.json();
    const updated = await prisma.chartOfAccount.update({
      where: { id },
      data: {
        accountName: accountName || existing.accountName,
        category: category || existing.category,
        type: type || existing.type,
        debitRule: debitRule !== undefined ? debitRule : existing.debitRule,
        creditRule: creditRule !== undefined ? creditRule : existing.creditRule,
        description: description !== undefined ? description : existing.description,
        isActive: isActive !== undefined ? isActive : existing.isActive,
      },
    });

    return ok({ success: true, data: updated, message: "Account updated successfully" });
  }
);

export const DELETE = createHandler(
  { permission: "manage_billing", parseIdParam: "id", errorMessage: "Failed to delete account" },
  async ({ session, id }) => {
    const existing = await findOrgChartAccount(session, id);
    if (!existing) throw new HttpError(404, "Account not found");

    const usedCount = await prisma.journalEntryLine.count({
      where: { accountId: id, journalEntry: orgWhere(session) },
    });
    if (usedCount > 0) throw new HttpError(400, "Cannot delete account with existing journal entries");

    await prisma.chartOfAccount.delete({ where: { id } });
    return ok({ success: true, message: "Account deleted successfully" });
  }
);
