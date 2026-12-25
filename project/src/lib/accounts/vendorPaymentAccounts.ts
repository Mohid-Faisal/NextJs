import type { PrismaClient } from "@prisma/client";

export type ChartAccountRow = {
  id: number;
  accountName: string;
  category: string;
};

/** Matches Expense > Vendor Payments: debit Accounts Payable; credit Cash or Bank by mode. */
export function resolveVendorPaymentAccountIds(
  accounts: ChartAccountRow[],
  paymentMethod: string
): { debitAccountId: number; creditAccountId: number } | null {
  const ap = accounts.find((a) => a.accountName === "Accounts Payable");
  if (!ap) return null;

  const cash = accounts.find((a) => a.accountName === "Cash");
  const bank = accounts.find(
    (a) =>
      a.accountName === "Bank Account" ||
      a.accountName === "Bank" ||
      (a.category === "Asset" && a.accountName.toLowerCase().includes("bank"))
  );

  const isBankMode = paymentMethod === "BANK_TRANSFER" || paymentMethod === "CHECK" || paymentMethod === "CREDIT_CARD";
  const credit = isBankMode ? bank || cash : cash;
  return credit ? { debitAccountId: ap.id, creditAccountId: credit.id } : null;
}

export function normalizePaymentMethod(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "CASH";
  const upper = trimmed.toUpperCase().replace(/[\s-]+/g, "_");
  const lower = trimmed.toLowerCase();

  if (upper === "CASH" || upper === "C") return "CASH";
  if (["BANK_TRANSFER", "BANK", "TRANSFER", "WIRE", "EFT"].includes(upper) || lower.includes("bank") || lower.includes("transfer")) {
    return "BANK_TRANSFER";
  }
  if (upper === "CHECK" || upper === "CHEQUE" || lower.includes("check") || lower.includes("cheque")) {
    return "CHECK";
  }
  if (upper === "CREDIT_CARD" || upper === "CARD" || (lower.includes("credit") && lower.includes("card"))) {
    return "CREDIT_CARD";
  }
  return "CASH";
}

/** Latest vendor bill dated strictly before the payment calendar day (invoiceDate < start of payment date). */
export async function findLatestVendorInvoiceBeforePaymentDate(
  prisma: PrismaClient,
  vendorId: number,
  paymentDate: Date,
  organizationId?: number
) {
  const dayStart = new Date(paymentDate);
  dayStart.setHours(0, 0, 0, 0);

  return prisma.invoice.findFirst({
    where: {
      ...(organizationId != null ? { organizationId } : {}),
      vendorId,
      profile: "Vendor",
      invoiceDate: { lt: dayStart },
    },
    orderBy: [{ invoiceDate: "desc" }, { id: "desc" }],
    include: { vendor: true },
  });
}
