import { format } from "date-fns";
import type { PrismaClient } from "@prisma/client";
import { isUniqueViolation, money, round2 } from "@/lib/core/format";
import { type ChartAccountRow, resolveVendorPaymentAccountIds } from "@/lib/accounts/vendorPaymentAccounts";

/** Matches "Skynet Worldwide Express" and common variants (case-insensitive). */
export function isSkynetWorldwideExpressVendor(companyName: string): boolean {
  const n = companyName.toLowerCase().trim();
  return n.includes("skynet") && n.includes("worldwide") && n.includes("express");
}

/** Matches "APX Logistics" and common variants (case-insensitive). */
export function isApxLogisticsVendor(companyName: string): boolean {
  const n = companyName.toLowerCase().trim();
  return n.includes("apx") && n.includes("logistics");
}

async function vendorExpensePaidTotalsByInvoice(
  prisma: PrismaClient,
  organizationId: number,
  invoiceNumbers: string[]
): Promise<Map<string, number>> {
  const map = new Map<string, number>();
  if (invoiceNumbers.length === 0) return map;

  const rows = await prisma.payment.groupBy({
    by: ["invoice"],
    where: { organizationId, transactionType: "EXPENSE", invoice: { in: invoiceNumbers } },
    _sum: { amount: true },
  });
  for (const row of rows) {
    if (row.invoice) map.set(row.invoice, money(row._sum.amount));
  }
  return map;
}

async function getJournalEntryBase(prisma: PrismaClient): Promise<number> {
  let maxExisting = 0;
  try {
    const rows = await prisma.$queryRaw<{ max: number | null }[]>`
      SELECT MAX(CAST(SUBSTRING(\`entryNumber\` FROM 4) AS SIGNED)) AS max
      FROM \`JournalEntry\`
      WHERE \`entryNumber\` REGEXP '^JE-[0-9]+$'
    `;
    maxExisting = Number(rows[0]?.max ?? 0) || 0;
  } catch {
    const last = await prisma.journalEntry.findFirst({ orderBy: { id: "desc" }, select: { entryNumber: true } });
    const n = last ? parseInt(last.entryNumber.split("-")[1] ?? "", 10) : 0;
    maxExisting = Number.isFinite(n) ? n : 0;
  }
  return Math.max(maxExisting, Date.now() * 1000) + 1;
}

export type VendorBulkAutoPayRow = {
  invoiceNumber: string;
  success: boolean;
  skipped?: boolean;
  amount?: number;
  paymentDate?: string;
  message?: string;
};

export type VendorBulkAutoPayResult = {
  success: boolean;
  vendorId: number;
  vendorName: string;
  summary: {
    invoicesConsidered: number;
    paymentsCreated: number;
    skippedAlreadyPaid: number;
    failed: number;
  };
  results: VendorBulkAutoPayRow[];
};

export type VendorBulkAutoPayOptions = {
  onProgress?: (line: string) => void;
  organizationId?: number;
};

export type VendorPaymentMethod = "CASH" | "BANK_TRANSFER";

export type VendorBulkAutoPayConfig = {
  paymentMethod: VendorPaymentMethod;
  description: string;
  validateVendor?: (companyName: string) => boolean;
  vendorMismatchMessage?: string;
};

/** Generic Skynet/APX bulk auto-pay: settles every unpaid Vendor invoice for the given vendor. */
export async function runVendorBulkAutoPay(
  prisma: PrismaClient,
  vendorId: number,
  config: VendorBulkAutoPayConfig,
  options?: VendorBulkAutoPayOptions
): Promise<{ ok: true; data: VendorBulkAutoPayResult } | { ok: false; status: number; error: string }> {
  const log = options?.onProgress;
  const organizationId = options?.organizationId;
  if (organizationId == null) return { ok: false, status: 400, error: "organizationId is required" };
  if (!Number.isFinite(vendorId)) return { ok: false, status: 400, error: "Valid vendorId is required" };

  const vendor = await prisma.vendors.findFirst({ where: { id: vendorId, organizationId } });
  if (!vendor) return { ok: false, status: 404, error: "Vendor not found" };

  if (config.validateVendor && !config.validateVendor(vendor.CompanyName)) {
    return {
      ok: false,
      status: 403,
      error: config.vendorMismatchMessage ?? "Vendor name does not match the expected pattern for this auto-pay.",
    };
  }

  const [accounts, invoices] = await Promise.all([
    prisma.chartOfAccount.findMany({ where: { isActive: true, organizationId }, select: { id: true, accountName: true, category: true } }),
    prisma.invoice.findMany({
      where: { vendorId, profile: "Vendor", organizationId },
      include: { shipment: { select: { shipmentDate: true } }, vendor: { select: { id: true, CompanyName: true } } },
      orderBy: [{ invoiceDate: "asc" }, { id: "asc" }],
    }),
  ]);

  const accountIds = resolveVendorPaymentAccountIds(accounts as ChartAccountRow[], config.paymentMethod);
  if (!accountIds) {
    const credit = config.paymentMethod === "CASH" ? "Cash" : "Bank Account";
    return { ok: false, status: 400, error: `Could not resolve chart of accounts (Accounts Payable / ${credit})` };
  }

  const [paidByInvoice, jeBase] = await Promise.all([
    vendorExpensePaidTotalsByInvoice(prisma, organizationId, invoices.map((i) => i.invoiceNumber)),
    getJournalEntryBase(prisma),
  ]);

  let nextJENum = jeBase;
  let runningVendorBalance = money(vendor.currentBalance);
  const results: VendorBulkAutoPayRow[] = [];

  for (let i = 0; i < invoices.length; i++) {
    const inv = invoices[i];
    const remaining = round2(Math.max(0, money(inv.totalAmount) - (paidByInvoice.get(inv.invoiceNumber) ?? 0)));
    if (remaining <= 0.005) {
      log?.(`[${i + 1}/${invoices.length}] ${inv.invoiceNumber} — skip (already paid)`);
      results.push({ invoiceNumber: inv.invoiceNumber, success: true, skipped: true, message: "Already paid" });
      continue;
    }

    const paymentDate = new Date(inv.shipment?.shipmentDate ?? inv.invoiceDate);
    const paymentDateStr = format(paymentDate, "yyyy-MM-dd");
    const reference = inv.invoiceNumber;
    const previousBalance = runningVendorBalance;
    const newBalance = previousBalance - remaining;

    let txError: unknown = null;
    let committed = false;

    for (let bump = 0; bump < 5 && !committed; bump++) {
      const entryNumber = `JE-${nextJENum + bump}`;
      try {
        await prisma.$transaction(
          async (tx) => {
            const payment = await tx.payment.create({
              data: {
                organizationId,
                transactionType: "EXPENSE",
                category: "Vendor Payment",
                date: paymentDate,
                amount: remaining,
                fromPartyType: "US",
                fromCustomerId: null,
                fromCustomer: "",
                toPartyType: "VENDOR",
                toVendorId: vendorId,
                toVendor: vendor.CompanyName ?? "",
                mode: config.paymentMethod,
                reference,
                invoice: inv.invoiceNumber,
                description: config.description,
              },
            });
            await tx.paymentAllocation.create({
              data: { organizationId, paymentId: payment.id, invoiceId: inv.id, amount: remaining },
            });
            await tx.vendorTransaction.create({
              data: {
                organizationId,
                vendorId,
                type: "CREDIT",
                amount: remaining,
                description: config.description,
                reference,
                invoice: inv.invoiceNumber,
                previousBalance,
                newBalance,
                createdAt: paymentDate,
              },
            });
            await tx.vendors.update({ where: { id: vendorId }, data: { currentBalance: newBalance } });
            await tx.invoice.update({
              where: { organizationId_invoiceNumber: { organizationId, invoiceNumber: inv.invoiceNumber } },
              data: { status: "Paid" },
            });
            await tx.journalEntry.create({
              data: {
                organizationId,
                entryNumber,
                date: paymentDate,
                description: `Invoice Payment: Vendor payment for ${inv.invoiceNumber} - ${config.description}`,
                reference,
                totalDebit: remaining,
                totalCredit: remaining,
                isPosted: true,
                postedAt: paymentDate,
                lines: {
                  create: [
                    { accountId: accountIds.debitAccountId, debitAmount: remaining, creditAmount: 0, description: "Debit: Vendor payment", reference },
                    { accountId: accountIds.creditAccountId, debitAmount: 0, creditAmount: remaining, description: "Credit: Vendor payment", reference },
                  ],
                },
              },
            });
          },
          { timeout: 60_000, maxWait: 30_000 }
        );
        committed = true;
        nextJENum += bump + 1;
      } catch (e) {
        txError = e;
        if (isUniqueViolation(e)) continue;
        try {
          const check = await prisma.invoice.findFirst({
            where: { organizationId, invoiceNumber: inv.invoiceNumber },
            select: { status: true },
          });
          if (check?.status === "Paid") {
            committed = true;
            nextJENum += bump + 1;
            break;
          }
        } catch {
          // ignore re-check failure
        }
        break;
      }
    }

    if (committed) {
      runningVendorBalance = newBalance;
      results.push({ invoiceNumber: inv.invoiceNumber, success: true, skipped: false, amount: remaining, paymentDate: paymentDateStr });
      log?.(`[${i + 1}/${invoices.length}] ${inv.invoiceNumber} — paid`);
    } else {
      const msg = txError instanceof Error ? txError.message : "Payment failed";
      results.push({ invoiceNumber: inv.invoiceNumber, success: false, message: msg });
      log?.(`[${i + 1}/${invoices.length}] ${inv.invoiceNumber} — FAILED: ${msg}`);
    }
  }

  const paymentsCreated = results.filter((r) => r.success && !r.skipped).length;
  const skippedAlreadyPaid = results.filter((r) => r.skipped).length;
  const failed = results.filter((r) => !r.success).length;

  return {
    ok: true,
    data: {
      success: failed === 0,
      vendorId,
      vendorName: vendor.CompanyName,
      summary: { invoicesConsidered: invoices.length, paymentsCreated, skippedAlreadyPaid, failed },
      results,
    },
  };
}

export type SkynetVendorAutoPayRow = VendorBulkAutoPayRow;
export type SkynetVendorAutoPayResult = VendorBulkAutoPayResult;
export type SkynetVendorAutoPayOptions = VendorBulkAutoPayOptions;

export function runSkynetVendorAutoPay(prisma: PrismaClient, vendorId: number, options?: VendorBulkAutoPayOptions) {
  return runVendorBulkAutoPay(
    prisma,
    vendorId,
    {
      paymentMethod: "CASH",
      description: "Cash paid",
      validateVendor: isSkynetWorldwideExpressVendor,
      vendorMismatchMessage:
        "This action is only allowed for Skynet Worldwide Express (vendor name must include skynet, worldwide, and express)",
    },
    options
  );
}

export function runApxLogisticsAutoPay(prisma: PrismaClient, vendorId: number, options?: VendorBulkAutoPayOptions) {
  return runVendorBulkAutoPay(
    prisma,
    vendorId,
    {
      paymentMethod: "BANK_TRANSFER",
      description: "IB- Funds Transfer",
      validateVendor: isApxLogisticsVendor,
      vendorMismatchMessage:
        "This action is only allowed for APX Logistics (vendor name must include apx and logistics)",
    },
    options
  );
}
