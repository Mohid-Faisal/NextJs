import { format } from "date-fns";
import type { PrismaClient } from "@prisma/client";
import { isUniqueViolation, money, round2 } from "@/lib/core/format";
import { getAccountingLockDate, isDateLocked } from "@/lib/accounts/accountingGuards";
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

/** Parse legacy `| ALLOCATIONS:inv1:amt1|inv2:amt2` suffixes stored in Payment.description. */
export function parseLegacyAllocations(
  description: string | null | undefined
): Array<{ invoiceNumber: string; amount: number }> {
  if (!description || !description.includes("ALLOCATIONS:")) return [];
  const raw = description.split("ALLOCATIONS:")[1]?.trim().split(/\s/)[0] ?? "";
  if (!raw) return [];
  const out: Array<{ invoiceNumber: string; amount: number }> = [];
  for (const pair of raw.split("|")) {
    const [invRaw, amtRaw] = pair.split(":");
    const invoiceNumber = (invRaw ?? "").trim();
    const amount = round2(parseFloat((amtRaw ?? "").trim()));
    if (invoiceNumber && Number.isFinite(amount) && amount > 0) {
      out.push({ invoiceNumber, amount });
    }
  }
  return out;
}

export async function vendorExpensePaidTotalsByInvoice(
  prisma: PrismaClient,
  organizationId: number,
  vendorId: number,
  invoices: Array<{ id: number; invoiceNumber: string }>
): Promise<Map<string, number>> {
  const map = new Map<string, number>();
  if (invoices.length === 0) return map;

  const add = (invoiceNumber: string, amount: number) => {
    if (!invoiceNumber || amount <= 0) return;
    map.set(invoiceNumber, round2((map.get(invoiceNumber) ?? 0) + amount));
  };

  const invoiceIdToNum = new Map(invoices.map((i) => [i.id, i.invoiceNumber]));
  const invoiceIds = invoices.map((i) => i.id);
  const invoiceNumbers = invoices.map((i) => i.invoiceNumber);

  const [allocRows, directPayments] = await Promise.all([
    prisma.paymentAllocation.groupBy({
      by: ["invoiceId"],
      where: { organizationId, invoiceId: { in: invoiceIds } },
      _sum: { amount: true },
    }),
    prisma.payment.findMany({
      where: {
        organizationId,
        transactionType: "EXPENSE",
        OR: [{ toVendorId: vendorId }, { invoice: { in: invoiceNumbers } }],
      },
      select: {
        amount: true,
        invoice: true,
        description: true,
        allocations: { select: { invoiceId: true, amount: true } },
      },
    }),
  ]);

  for (const row of allocRows) {
    const invNum = invoiceIdToNum.get(row.invoiceId);
    if (invNum) add(invNum, money(row._sum.amount));
  }

  for (const p of directPayments) {
    const payAmt = money(p.amount);
    const allocs = p.allocations ?? [];
    if (allocs.length > 0) {
      const allocatedSum = allocs.reduce((s, a) => s + money(a.amount), 0);
      const primaryNum = p.invoice?.trim() || "";
      const primaryAllocated = primaryNum
        ? allocs.some((a) => invoiceIdToNum.get(a.invoiceId) === primaryNum)
        : true;
      if (primaryNum && !primaryAllocated) {
        add(primaryNum, Math.max(0, round2(payAmt - allocatedSum)));
      }
      continue;
    }

    const legacy = parseLegacyAllocations(p.description);
    if (legacy.length > 0) {
      let legacySum = 0;
      for (const item of legacy) {
        add(item.invoiceNumber, item.amount);
        legacySum = round2(legacySum + item.amount);
      }
      if (p.invoice?.trim()) {
        add(p.invoice.trim(), Math.max(0, round2(payAmt - legacySum)));
      }
      continue;
    }

    if (p.invoice?.trim()) {
      add(p.invoice.trim(), payAmt);
    }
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

  const [accounts, invoices, lockDate] = await Promise.all([
    prisma.chartOfAccount.findMany({ where: { isActive: true, organizationId }, select: { id: true, accountName: true, category: true } }),
    prisma.invoice.findMany({
      where: { vendorId, profile: "Vendor", organizationId },
      include: { shipment: { select: { shipmentDate: true, cosPending: true } }, vendor: { select: { id: true, CompanyName: true } } },
      orderBy: [{ invoiceDate: "asc" }, { id: "asc" }],
    }),
    getAccountingLockDate(organizationId),
  ]);

  const accountIds = resolveVendorPaymentAccountIds(accounts as ChartAccountRow[], config.paymentMethod);
  if (!accountIds) {
    const credit = config.paymentMethod === "CASH" ? "Cash" : "Bank Account";
    return { ok: false, status: 400, error: `Could not resolve chart of accounts (Accounts Payable / ${credit})` };
  }

  const [paidByInvoice, jeBase] = await Promise.all([
    vendorExpensePaidTotalsByInvoice(prisma, organizationId, vendorId, invoices),
    getJournalEntryBase(prisma),
  ]);

  let nextJENum = jeBase;
  let runningVendorBalance = money(vendor.currentBalance);
  const results: VendorBulkAutoPayRow[] = [];

  for (let i = 0; i < invoices.length; i++) {
    const inv = invoices[i];
    if (inv.status === "Pending Cost" || inv.shipment?.cosPending || money(inv.totalAmount) <= 0) {
      log?.(`[${i + 1}/${invoices.length}] ${inv.invoiceNumber} — skip (vendor cost pending)`);
      results.push({ invoiceNumber: inv.invoiceNumber, success: true, skipped: true, message: "Pending vendor cost" });
      continue;
    }
    const remaining = round2(Math.max(0, money(inv.totalAmount) - (paidByInvoice.get(inv.invoiceNumber) ?? 0)));
    if (inv.status === "Paid" || remaining <= 0.005) {
      log?.(`[${i + 1}/${invoices.length}] ${inv.invoiceNumber} — skip (already paid)`);
      results.push({ invoiceNumber: inv.invoiceNumber, success: true, skipped: true, message: "Already paid" });
      continue;
    }

    const paymentDate = new Date(inv.shipment?.shipmentDate ?? inv.invoiceDate);
    if (isDateLocked(paymentDate, lockDate)) {
      log?.(`[${i + 1}/${invoices.length}] ${inv.invoiceNumber} — skip (period locked through ${lockDate})`);
      results.push({ invoiceNumber: inv.invoiceNumber, success: true, skipped: true, message: `Period locked through ${lockDate}` });
      continue;
    }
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
                paymentId: payment.id,
                invoiceId: inv.id,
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
                paymentId: payment.id,
                invoiceId: inv.id,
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
