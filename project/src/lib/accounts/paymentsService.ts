import type { NextRequest } from "next/server";
import type { PrismaClient } from "@prisma/client";
import { format } from "date-fns";
import { prisma } from "@/lib/prisma";
import { audit } from "@/lib/audit";
import { parseWorkbook, getFirstWorksheet, sheetToJson } from "@/lib/excel";
import { parseDateInputAsLocalDate } from "@/lib/noteFormats";
import { createHandler, HttpError, ok } from "@/lib/api/handler";
import type { SessionPayload } from "@/lib/core/auth";
import { findOrgInvoiceByNumber, findOrgPayment, nextJournalEntryNumber, orgData, orgWhere } from "@/lib/core/tenant";
import { money, parseAmount, parseFlexibleDate, parseListPaging } from "@/lib/core/format";
import { findCashOrBankAccount, type ChartAccountLike } from "@/lib/accounts/defaultAccounts";
import {
  calculateInvoicePaymentStatus,
  calculateInvoicesPaymentStatuses,
  processPaymentWithAllocation,
  reallocatePaymentAcrossInvoices,
  syncPartyInvoiceStatuses,
} from "@/lib/accounts/invoicePayments";
import { createJournalEntryForPaymentProcess } from "@/lib/accounts/createJournalEntryForPaymentProcess";
import { assertNoDuplicatePayment, assertPeriodOpen, getAccountingLockDate, isDateLocked } from "@/lib/accounts/accountingGuards";
import { cleanupOrphanPaymentJournalEntriesAfterDelete, findJournalEntriesForPayment } from "@/lib/accounts/cleanupOrphanPaymentJournalEntries";
import { normalizePaymentMethod, resolveVendorPaymentAccountIds, type ChartAccountRow } from "@/lib/accounts/vendorPaymentAccounts";
import type { VendorBulkAutoPayOptions, VendorBulkAutoPayResult } from "@/lib/accounts/skynetVendorAutoPay";

const TYPE_MAP: Record<string, string> = { Income: "INCOME", Expense: "EXPENSE", Transfer: "TRANSFER", Adjustment: "ADJUSTMENT", Equity: "EQUITY", Return: "ADJUSTMENT" };
const MODE_MAP: Record<string, string> = { Cash: "CASH", "Bank Transfer": "BANK_TRANSFER", Card: "CARD", Cheque: "CHEQUE" };
const EXCEL_TYPE_MAP: Record<string, string> = { income: "INCOME", incomes: "INCOME", expense: "EXPENSE", expenses: "EXPENSE", expence: "EXPENSE", expences: "EXPENSE", transfer: "TRANSFER", transfers: "TRANSFER", adjustment: "ADJUSTMENT", equity: "EQUITY" };
const EXCEL_MODE_MAP: Record<string, string> = { cash: "CASH", "bank transfer": "BANK_TRANSFER", bank: "BANK_TRANSFER", banktransfer: "BANK_TRANSFER", card: "CARD", "credit card": "CARD", cheque: "CHEQUE", check: "CHEQUE" };
const VALID_SORT_FIELDS = new Set(["id", "date", "amount", "category", "mode", "reference", "invoice"]);

const httpMsgError = (status: number, msg: string) => new HttpError(status, msg, { message: msg });
const normalizeExcelKey = (s: string) => s.trim().toLowerCase().replace(/[_]+/g, " ").replace(/\s+/g, " ");

export function getExcelField(row: Record<string, unknown>, candidates: string[]): unknown {
  const map = new Map(Object.entries(row).map(([k, v]) => [normalizeExcelKey(String(k)), v]));
  for (const c of candidates) {
    const v = map.get(normalizeExcelKey(c));
    if (v !== undefined && v !== "") return v;
  }
  return undefined;
}

export async function readExcelUpload(req: NextRequest) {
  const formData = await req.formData();
  const file = formData.get("file");
  if (!file || !(file instanceof Blob)) throw new HttpError(400, "Excel file is required");
  const sheet = getFirstWorksheet(await parseWorkbook(Buffer.from(await file.arrayBuffer())));
  if (!sheet) throw new HttpError(400, "Workbook has no sheets");
  return { formData, rows: sheetToJson<Record<string, unknown>>(sheet, { defval: "" }) };
}

function findCategoryAccount(accounts: ChartAccountLike[], categoryName: string, prismaCategory: "Expense" | "Revenue", fallback = false) {
  const lower = (categoryName || "").toLowerCase().trim();
  const inCat = accounts.filter((a) => a.category === prismaCategory);
  if (!lower) return fallback ? inCat[0] : undefined;
  return (
    inCat.find((a) => a.accountName.toLowerCase() === lower) ??
    inCat.find((a) => a.accountName.toLowerCase().includes(lower)) ??
    inCat.find((a) => lower.includes(a.accountName.toLowerCase())) ??
    (fallback ? inCat[0] : undefined)
  );
}

async function ensureUniquePaymentReference(session: SessionPayload, reference: unknown, excludeId?: number, withMsg = false): Promise<string | null> {
  if (typeof reference !== "string" || !reference.trim()) return null;
  const trimmed = reference.trim();
  const existing = await prisma.payment.findFirst({
    where: orgWhere(session, { reference: trimmed, ...(excludeId != null ? { id: { not: excludeId } } : {}) }),
    select: { id: true },
  });
  if (existing) {
    const msg = `A transaction with reference "${trimmed}" already exists (Transaction #${existing.id}). Reference number must be unique.`;
    throw withMsg ? httpMsgError(400, msg) : new HttpError(400, msg);
  }
  return trimmed;
}

function createBalancedPaymentJE(
  db: any,
  opts: { organizationId: number; entryNumber: string; date: Date; category: string; description: string; reference: string; amount: number; debitAccountId: number; creditAccountId: number; paymentId?: number; invoiceId?: number; includeOrgOnLines?: boolean }
) {
  const lineOrg = opts.includeOrgOnLines ? { organizationId: opts.organizationId } : {};
  return db.journalEntry.create({
    data: {
      organizationId: opts.organizationId,
      entryNumber: opts.entryNumber,
      date: opts.date,
      description: opts.description,
      reference: opts.reference,
      ...(opts.paymentId != null ? { paymentId: opts.paymentId } : {}),
      ...(opts.invoiceId != null ? { invoiceId: opts.invoiceId } : {}),
      totalDebit: opts.amount,
      totalCredit: opts.amount,
      isPosted: true,
      postedAt: opts.date,
      lines: {
        create: [
          { ...lineOrg, accountId: opts.debitAccountId, debitAmount: opts.amount, creditAmount: 0, description: `Debit: ${opts.category}`, reference: opts.reference },
          { ...lineOrg, accountId: opts.creditAccountId, debitAmount: 0, creditAmount: opts.amount, description: `Credit: ${opts.category}`, reference: opts.reference },
        ],
      },
    },
  });
}

// ─── List & Create Internal Payments ─────────────────────────────────────────

async function attachJournalEntriesToPayments(session: SessionPayload, payments: any[]) {
  if (payments.length === 0) return payments;
  const paymentKeys = payments.flatMap((p) => [`Payment-${p.id}`, `PAY-${p.id}`]);
  const bankRefs = [...new Set(payments.map((p) => (p.reference ?? "").trim()).filter((r: string) => r && !r.startsWith("Payment-") && !r.startsWith("PAY-")))];

  const journalEntries = await prisma.journalEntry.findMany({
    where: orgWhere(session, { OR: [{ reference: { in: paymentKeys } }, ...(bankRefs.length ? [{ reference: { in: bankRefs } }] : [])] }),
    select: { entryNumber: true, reference: true, totalDebit: true, date: true },
  });

  const byRef = new Map<string, typeof journalEntries>();
  for (const je of journalEntries) {
    const key = (je.reference ?? "").trim();
    if (!key) continue;
    const list = byRef.get(key) ?? [];
    list.push(je);
    byRef.set(key, list);
  }

  return payments.map((p) => {
    const unique = byRef.get(`Payment-${p.id}`)?.[0] ?? byRef.get(`PAY-${p.id}`)?.[0] ?? null;
    if (unique) return { ...p, journalEntry: unique };
    const candidates = (p.reference ?? "").trim() ? byRef.get((p.reference ?? "").trim()) ?? [] : [];
    const matched = candidates.length <= 1
      ? candidates[0] ?? null
      : candidates.find((je) => Math.abs(money(je.totalDebit) - money(p.amount)) < 0.009) ?? candidates[0];
    return { ...p, journalEntry: matched };
  });
}

export async function listPayments(session: SessionPayload, searchParams: URLSearchParams) {
  const { take: limit, skip } = parseListPaging(searchParams, 10);
  const type = searchParams.get("type") || "All";
  const mode = searchParams.get("mode") || "All";
  const toPartyType = searchParams.get("toPartyType") || "All";
  const fromPartyType = searchParams.get("fromPartyType") || "All";
  const searchRaw = searchParams.get("search") || "";
  const search = searchRaw.toLowerCase();
  const fromDate = searchParams.get("fromDate");
  const toDate = searchParams.get("toDate");
  const sortField = VALID_SORT_FIELDS.has(searchParams.get("sortField") || "") ? searchParams.get("sortField")! : "date";
  const sortOrder = (searchParams.get("sortOrder") || "desc").toLowerCase() === "asc" ? "asc" : "desc";

  const where: any = { ...orgWhere(session) };
  if (type !== "All") where.transactionType = TYPE_MAP[type] ?? type;
  if (mode !== "All") where.mode = MODE_MAP[mode] ?? mode;
  if (toPartyType !== "All") where.toPartyType = toPartyType;
  if (fromPartyType !== "All") where.fromPartyType = fromPartyType;

  if (search) {
    const fields = ["category", "fromCustomer", "toVendor", "reference", "invoice", "description"];
    const or: any[] = fields.map((f) => ({ [f]: { contains: search } }));
    if (searchRaw && searchRaw !== search) or.push(...fields.map((f) => ({ [f]: { contains: searchRaw } })));
    const tk = Object.keys(TYPE_MAP).find((k) => k.toLowerCase().includes(search));
    if (tk) or.push({ transactionType: TYPE_MAP[tk] });
    const mk = Object.keys(MODE_MAP).find((k) => k.toLowerCase().includes(search));
    if (mk) or.push({ mode: MODE_MAP[mk] });
    const num = Number(searchRaw);
    if (!isNaN(num)) or.push({ id: num }, { amount: num });
    where.OR = or;
  }
  if (fromDate || toDate) where.date = { ...(fromDate ? { gte: new Date(fromDate) } : {}), ...(toDate ? { lte: new Date(toDate) } : {}) };

  const countWhere = { ...where };
  delete countWhere.transactionType;

  const hasTypeFilter = type !== "All";
  const [rawPayments, sumResult, typeCountGroups, filteredTotal] = await Promise.all([
    prisma.payment.findMany({
      where,
      orderBy: { [sortField]: sortOrder },
      skip,
      take: limit,
      select: {
        id: true,
        transactionType: true,
        category: true,
        date: true,
        amount: true,
        fromPartyType: true,
        fromCustomer: true,
        toPartyType: true,
        toVendorId: true,
        toVendor: true,
        mode: true,
        reference: true,
        invoice: true,
        description: true,
      },
    }),
    prisma.payment.aggregate({ where, _sum: { amount: true } }),
    prisma.payment.groupBy({ by: ["transactionType"], where: countWhere, _count: { _all: true } }),
    hasTypeFilter ? prisma.payment.count({ where }) : Promise.resolve(null),
  ]);

  let income = 0;
  let expense = 0;
  let transfer = 0;
  let adj = 0;
  let totalCount = 0;
  for (const g of typeCountGroups) {
    const c = g._count._all;
    totalCount += c;
    if (g.transactionType === "INCOME") income = c;
    else if (g.transactionType === "EXPENSE") expense = c;
    else if (g.transactionType === "TRANSFER") transfer = c;
    else if (g.transactionType === "ADJUSTMENT") adj = c;
  }
  const total = filteredTotal ?? totalCount;

  const payments = await attachJournalEntriesToPayments(session, rawPayments);
  return {
    payments: payments.map((p: any) => ({
      id: p.id, transactionType: p.transactionType, category: p.category,
      date: (p.date instanceof Date ? p.date : new Date(p.date)).toISOString(), amount: p.amount,
      fromAccount: p.fromCustomer?.CompanyName ?? p.fromCustomer ?? (p.fromPartyType === "US" ? "Us" : ""),
      toAccount: p.toVendor?.CompanyName ?? p.toVendor ?? (p.toPartyType === "US" ? "Us" : ""),
      toPartyType: p.toPartyType, toVendorId: p.toVendorId ?? undefined, mode: p.mode,
      reference: p.reference ?? undefined, invoice: p.invoice ?? undefined, description: p.description ?? undefined,
      journalEntryNumber: p.journalEntry?.entryNumber ?? undefined,
    })),
    total,
    totalAmount: money(sumResult._sum.amount),
    counts: { total: totalCount, income, expense, transfer, return: adj },
  };
}

export async function createInternalPayment(session: SessionPayload, body: any) {
  if (session.email === "demo@psswe.com" && (await prisma.payment.count({ where: orgWhere(session) })) >= 15) {
    throw httpMsgError(403, "Demo transaction limit reached (max 15). Please start a 14-Day Free Trial for unlimited transactions!");
  }
  for (const key of ["transactionType", "category", "date", "amount"]) {
    if (body[key] === undefined || body[key] === null || String(body[key]).trim() === "") throw httpMsgError(400, `${key} is required.`);
  }
  if (!body.debitAccountId || !body.creditAccountId) throw httpMsgError(400, "Both debit and credit accounts are required.");
  if (body.debitAccountId === body.creditAccountId) throw httpMsgError(400, "Debit and credit accounts must be different.");

  const paymentDate = parseDateInputAsLocalDate(body.date);
  const [trimmedRef] = await Promise.all([
    ensureUniquePaymentReference(session, body.reference, undefined, true),
    assertPeriodOpen(session.organizationId, paymentDate, "create payment"),
  ]);
  const data: any = {
    transactionType: TYPE_MAP[body.transactionType] ?? body.transactionType,
    category: body.category,
    date: paymentDate,
    amount: Number(body.amount),
    fromPartyType: "US",
    toPartyType: "US",
    mode: body.paymentMethod ? MODE_MAP[body.paymentMethod] ?? body.paymentMethod : null,
    reference: trimmedRef,
    invoice: body.invoice || null,
    description: body.description || null,
    fromCustomer: "Us",
    toVendor: "Us",
  };

  const dup = await prisma.payment.findFirst({
    where: orgWhere(session, { transactionType: data.transactionType, category: data.category, amount: data.amount, reference: data.reference, description: data.description, createdAt: { gte: new Date(Date.now() - 10_000) } }),
  });
  if (dup) return { success: true, message: "Payment added successfully.", payment: dup };

  const payment = await prisma.$transaction(async (tx) => {
    const created = await tx.payment.create({ data: orgData(session, data) });
    const entryNumber = await nextJournalEntryNumber(tx, session.organizationId);
    const userRef = body.reference ? ` (Ref: ${body.reference})` : "";
    await createBalancedPaymentJE(tx, {
      organizationId: session.organizationId, entryNumber, date: paymentDate, category: body.category,
      description: `Payment: ${body.category} - ${body.description || "No description"}${userRef}`,
      reference: `Payment-${created.id}`, paymentId: created.id, amount: Number(body.amount),
      debitAccountId: body.debitAccountId, creditAccountId: body.creditAccountId,
    });
    return created;
  });

  return { success: true, message: "Payment added successfully.", payment };
}

// ─── Payment Detail Sync, Update, Patch, Delete ──────────────────────────────

async function syncPartyCreditTransaction(
  session: SessionPayload, existing: any, opts: { newAmount: number; nextRef?: string | null; description?: string; newDate?: Date }
) {
  const paymentRef = existing.reference || `Payment-${existing.id}`;
  const amountDelta = opts.newAmount - money(existing.amount);

  for (const isCustomer of [true, false]) {
    const partyId = isCustomer ? existing.fromCustomerId : existing.toVendorId;
    if (!partyId || existing.transactionType !== (isCustomer ? "INCOME" : "EXPENSE")) continue;
    const txModel: any = isCustomer ? prisma.customerTransaction : prisma.vendorTransaction;
    const partyModel: any = isCustomer ? prisma.customers : prisma.vendors;
    // Prefer durable paymentId link; fall back to legacy reference/invoice match.
    const row =
      (await txModel.findFirst({ where: orgWhere(session, { paymentId: existing.id }) })) ??
      (await txModel.findFirst({
        where: orgWhere(session, { [isCustomer ? "customerId" : "vendorId"]: partyId, ...(existing.invoice ? { invoice: existing.invoice } : {}), reference: paymentRef, type: "CREDIT" }),
      }));
    if (!row) continue;

    if (Math.abs(amountDelta) > 0.0001) {
      const party = await partyModel.findFirst({ where: orgWhere(session, { id: partyId }) });
      if (party) await partyModel.update({ where: { id: party.id }, data: { currentBalance: money(party.currentBalance) + (isCustomer ? amountDelta : -amountDelta) } });
    }
    await txModel.update({
      where: { id: row.id },
      data: {
        amount: opts.newAmount,
        ...(opts.nextRef !== undefined ? { reference: opts.nextRef || row.reference } : {}),
        ...(opts.description !== undefined ? { description: opts.description || (existing.invoice ? `Payment for invoice ${existing.invoice}` : row.description) } : {}),
        ...(opts.newDate ? { createdAt: opts.newDate } : {}),
      },
    });
  }

  if (existing.invoice) await reallocatePaymentAcrossInvoices(prisma, session.organizationId, existing.id);
}

export async function updatePayment(session: SessionPayload, paymentId: number, body: any) {
  const existing = await findOrgPayment(session, paymentId);
  if (!existing) throw httpMsgError(404, "Payment not found");

  const nextRef = await ensureUniquePaymentReference(session, body.reference, paymentId, true);
  const newDate = body.date ? parseDateInputAsLocalDate(body.date) : existing.date;
  const newAmountNum = Number(body.amount) || 0;

  await Promise.all([
    assertPeriodOpen(session.organizationId, existing.date, "update payment"),
    assertPeriodOpen(session.organizationId, newDate, "move payment to date"),
  ]);
  const partyIdForDup =
    body.transactionType === "INCOME"
      ? (body.fromCustomerId ?? existing.fromCustomerId)
      : body.transactionType === "EXPENSE"
        ? (body.toVendorId ?? existing.toVendorId)
        : null;
  if (partyIdForDup && (body.transactionType === "INCOME" || body.transactionType === "EXPENSE")) {
    await assertNoDuplicatePayment(prisma, {
      organizationId: session.organizationId,
      transactionType: body.transactionType,
      partyId: Number(partyIdForDup),
      amount: newAmountNum,
      date: newDate,
      reference: nextRef,
      excludePaymentId: paymentId,
      allowDuplicate: Boolean(body.allowDuplicate),
    });
  }

  const updatedPayment = await prisma.payment.update({
    where: { id: paymentId },
    data: {
      transactionType: body.transactionType, category: body.category, date: newDate, amount: body.amount,
      fromPartyType: body.fromPartyType, fromCustomerId: body.fromCustomerId, toPartyType: body.toPartyType, toVendorId: body.toVendorId,
      mode: body.paymentMethod, reference: nextRef, description: body.description || null,
    },
  });

  try {
    await syncPartyCreditTransaction(session, existing, { newAmount: newAmountNum, nextRef, description: body.description, newDate });
  } catch (err) {
    console.error("Error updating customer/vendor transactions:", err);
  }

  if (body.updateJournalEntry && body.debitAccountId && body.creditAccountId) {
    try {
      const paymentKey = `Payment-${paymentId}`;
      const entries = await findJournalEntriesForPayment(session, { id: existing.id, reference: existing.reference, amount: money(existing.amount), date: existing.date, category: existing.category, invoice: existing.invoice });
      const je = entries[0] ? await prisma.journalEntry.findFirst({ where: orgWhere(session, { id: entries[0].id }) }) : null;
      if (je) {
        const userRef = body.reference ? ` (Ref: ${body.reference})` : "";
        await prisma.journalEntry.update({
          where: { id: je.id },
          data: { date: body.date ? newDate : je.date, description: `Payment: ${body.category} - ${body.description || "No description"}${userRef}`, reference: paymentKey, totalDebit: newAmountNum, totalCredit: newAmountNum },
        });
        await prisma.journalEntryLine.deleteMany({ where: { journalEntryId: je.id } });
        await prisma.journalEntryLine.createMany({
          data: [
            { journalEntryId: je.id, accountId: body.debitAccountId, debitAmount: newAmountNum, creditAmount: 0, description: `Debit: ${body.category}`, reference: paymentKey },
            { journalEntryId: je.id, accountId: body.creditAccountId, debitAmount: 0, creditAmount: newAmountNum, description: `Credit: ${body.category}`, reference: paymentKey },
          ],
        });
      }
    } catch (err) {
      console.error("Journal entry update error:", err);
    }
  }

  return { success: true, message: "Payment updated successfully", data: updatedPayment };
}

export async function patchPaymentAmount(session: SessionPayload, paymentId: number, body: any) {
  const existing = await findOrgPayment(session, paymentId);
  if (!existing) throw httpMsgError(404, "Payment not found");
  if (body.amount === undefined) throw httpMsgError(400, "Amount is required for update");
  await assertPeriodOpen(session.organizationId, existing.date, "update payment amount");

  const newAmountNum = parseFloat(body.amount) || 0;
  const updatedPayment = await prisma.payment.update({ where: { id: paymentId }, data: { amount: newAmountNum } });

  try {
    await syncPartyCreditTransaction(session, existing, { newAmount: newAmountNum });
  } catch (err) {
    console.error("Error syncing ledger on PATCH payment:", err);
  }

  if (body.updateJournalEntry) {
    try {
      const je = await prisma.journalEntry.findFirst({
        where: orgWhere(session, { OR: [{ reference: existing.reference }, { reference: `Payment-${existing.id}` }] }),
        include: { lines: true },
      });
      if (je) {
        await prisma.journalEntry.update({ where: { id: je.id }, data: { totalDebit: newAmountNum, totalCredit: newAmountNum } });
        await Promise.all(
          je.lines.flatMap((line) => {
            if (money(line.debitAmount) > 0) return [prisma.journalEntryLine.update({ where: { id: line.id }, data: { debitAmount: newAmountNum } })];
            if (money(line.creditAmount) > 0) return [prisma.journalEntryLine.update({ where: { id: line.id }, data: { creditAmount: newAmountNum } })];
            return [];
          })
        );
      }
    } catch (err) {
      console.error("Journal entry update error:", err);
    }
  }

  return { success: true, message: "Payment amount updated successfully", payment: updatedPayment };
}

export async function deletePayment(session: SessionPayload, paymentId: number) {
  const payment = await findOrgPayment(session, paymentId);
  if (!payment) throw new HttpError(404, "Payment not found");
  const [, existingAllocations] = await Promise.all([
    assertPeriodOpen(session.organizationId, payment.date, "delete payment"),
    prisma.paymentAllocation.findMany({ where: { paymentId: payment.id }, select: { invoiceId: true } }),
  ]);
  const allocatedInvoiceIds = Array.from(new Set(existingAllocations.map((a) => a.invoiceId)));

  const removePartyTxns = async (isCustomer: boolean, rows: any[], partyId: number) => {
    const txModel: any = isCustomer ? prisma.customerTransaction : prisma.vendorTransaction;
    const partyModel: any = isCustomer ? prisma.customers : prisma.vendors;
    const fk = isCustomer ? "customerId" : "vendorId";
    const allocs = payment.invoice
      ? await txModel.findMany({ where: orgWhere(session, { [fk]: partyId, reference: { startsWith: `CREDIT-${payment.invoice}` } }) })
      : [];
    const all = [...rows, ...allocs];
    if (all.length === 0) return;
    const sum = all.reduce((s, t) => s + money(t.amount), 0);
    await txModel.deleteMany({ where: { id: { in: all.map((t) => t.id) } } });
    const party = await partyModel.findFirst({ where: orgWhere(session, { id: partyId }) });
    if (party) await partyModel.update({ where: { id: party.id }, data: { currentBalance: money(party.currentBalance) + (isCustomer ? -sum : sum) } });
  };

  try {
    if (payment.fromCustomerId && payment.transactionType === "INCOME") {
      const byFk = await prisma.customerTransaction.findMany({ where: orgWhere(session, { paymentId: payment.id }) });
      const custTxns = byFk.length > 0 ? byFk : await prisma.customerTransaction.findMany({
        where: orgWhere(session, { customerId: payment.fromCustomerId, reference: payment.reference || `Payment-${payment.id}`, ...(payment.invoice ? { invoice: payment.invoice } : {}), type: "CREDIT" }),
      });
      await removePartyTxns(true, custTxns, payment.fromCustomerId);
    }

    if (payment.toVendorId && payment.transactionType === "EXPENSE") {
      const byFk = await prisma.vendorTransaction.findMany({ where: orgWhere(session, { paymentId: payment.id }) });
      const refCandidates = [payment.reference?.trim(), `Payment-${payment.id}`, `PAY-${payment.id}`].filter((r): r is string => Boolean(r));
      const hasSharedRef = payment.reference?.trim()
        ? (await prisma.payment.count({ where: orgWhere(session, { id: { not: payment.id }, toVendorId: payment.toVendorId, reference: payment.reference.trim() }) })) > 0
        : false;
      let venTxns = byFk.length > 0
        ? byFk
        : payment.invoice
          ? await prisma.vendorTransaction.findMany({ where: orgWhere(session, { vendorId: payment.toVendorId, reference: { in: refCandidates }, invoice: payment.invoice, type: "CREDIT" }) })
          : [];
      if (venTxns.length === 0 && !hasSharedRef) {
        venTxns = await prisma.vendorTransaction.findMany({ where: orgWhere(session, { vendorId: payment.toVendorId, reference: { in: refCandidates }, type: "CREDIT" }) });
      }
      if (hasSharedRef && venTxns.length > 1) {
        const payAmt = money(payment.amount);
        const payTime = payment.date ? new Date(payment.date).getTime() : 0;
        const exact = venTxns.filter((t) => Math.abs(money(t.amount) - payAmt) < 0.01);
        const pool = exact.length > 0 ? exact : venTxns;
        pool.sort((a, b) => Math.abs(new Date(a.createdAt).getTime() - payTime) - Math.abs(new Date(b.createdAt).getTime() - payTime));
        venTxns = [pool[0]];
      }
      await removePartyTxns(false, venTxns, payment.toVendorId);
    }
  } catch (err) {
    console.error("Error deleting customer/vendor transactions:", err);
  }

  try {
    const byFkJes = await prisma.journalEntry.findMany({
    where: orgWhere(session, { paymentId: payment.id }),
    select: { id: true, entryNumber: true, reference: true, date: true, description: true, totalDebit: true, totalCredit: true },
  });
  const jes = byFkJes.length > 0
    ? byFkJes
    : await findJournalEntriesForPayment(session, { id: payment.id, reference: payment.reference, amount: money(payment.amount), date: payment.date, category: payment.category, invoice: payment.invoice });
    await prisma.$transaction(async (tx) => {
      if (jes.length > 0) {
        const ids = jes.map((e) => e.id);
        await tx.journalEntryLine.deleteMany({ where: { journalEntryId: { in: ids } } });
        await tx.journalEntry.deleteMany({ where: { id: { in: ids } } });
      }
      await tx.paymentAllocation.deleteMany({ where: { paymentId } });
      await tx.payment.delete({ where: { id: paymentId } });
    });
    await cleanupOrphanPaymentJournalEntriesAfterDelete(session);
  } catch (err) {
    console.error("Error deleting payment journal entry:", err);
    throw new HttpError(500, "Failed to delete payment journal entry. Payment was not deleted.");
  }

  try {
    if (payment.fromCustomerId && payment.transactionType === "INCOME") {
      await syncPartyInvoiceStatuses(prisma, session.organizationId, "customer", payment.fromCustomerId);
    } else if (payment.toVendorId && payment.transactionType === "EXPENSE") {
      await syncPartyInvoiceStatuses(prisma, session.organizationId, "vendor", payment.toVendorId);
    } else {
      const toRefresh = new Map<number, { id: number; invoiceNumber: string; totalAmount: unknown; profile?: string | null }>();
      const [primaryInv, allocInvs] = await Promise.all([
        payment.invoice ? findOrgInvoiceByNumber(session, payment.invoice) : Promise.resolve(null),
        allocatedInvoiceIds.length > 0
          ? prisma.invoice.findMany({ where: orgWhere(session, { id: { in: allocatedInvoiceIds } }), select: { id: true, invoiceNumber: true, totalAmount: true, profile: true } })
          : Promise.resolve([]),
      ]);
      if (primaryInv) toRefresh.set(primaryInv.id, primaryInv);
      for (const inv of allocInvs) toRefresh.set(inv.id, inv);
      if (toRefresh.size > 0) {
        const statuses = await calculateInvoicesPaymentStatuses(prisma, [...toRefresh.values()], session.organizationId);
        const idsByStatus = new Map<string, number[]>();
        for (const [invId, st] of statuses) {
          const list = idsByStatus.get(st.status) ?? [];
          list.push(invId);
          idsByStatus.set(st.status, list);
        }
        await Promise.all(
          [...idsByStatus.entries()].map(([status, ids]) =>
            prisma.invoice.updateMany({ where: orgWhere(session, { id: { in: ids } }), data: { status } })
          )
        );
      }
    }
  } catch (err) {
    console.error("Error updating invoice status after payment delete:", err);
  }

  return { success: true, message: "Payment deleted successfully" };
}

// ─── Process Invoice Payment ─────────────────────────────────────────────────

export async function processInvoicePayment(session: SessionPayload, req: NextRequest, body: any) {
  const { invoiceNumber, paymentAmount, paymentType, paymentMethod, reference, description, paymentDate, debitAccountId, creditAccountId, enableAllocation = true } = body;
  if (!invoiceNumber || !paymentAmount || !paymentType || !reference) throw new HttpError(400, "Invoice number, payment amount, payment type, and reference are required");
  if (!debitAccountId || !creditAccountId) throw new HttpError(400, "Both debit and credit accounts are required");
  const paymentAmountNum = parseFloat(paymentAmount);
  if (!Number.isFinite(paymentAmountNum) || paymentAmountNum <= 0) throw new HttpError(400, "Payment amount must be a positive number");

  const [debitAccount, creditAccount, invoice] = await Promise.all([
    prisma.chartOfAccount.findFirst({ where: orgWhere(session, { id: parseInt(debitAccountId, 10) }), select: { id: true } }),
    prisma.chartOfAccount.findFirst({ where: orgWhere(session, { id: parseInt(creditAccountId, 10) }), select: { id: true } }),
    findOrgInvoiceByNumber(session, invoiceNumber),
  ]);
  if (!debitAccount || !creditAccount) throw new HttpError(400, "Debit or credit account not found in your organization");
  if (!invoice) throw new HttpError(404, "Invoice not found");

  await ensureUniquePaymentReference(session, reference);

  const effectivePaymentDate = paymentDate ? parseDateInputAsLocalDate(paymentDate) : new Date();
  const isCustomerPay = paymentType === "CUSTOMER_PAYMENT";
  const partyIdForGuard = isCustomerPay ? invoice.customerId : invoice.vendorId;
  const [, , dup] = await Promise.all([
    assertPeriodOpen(session.organizationId, effectivePaymentDate, "record payment"),
    isCustomerPay || paymentType === "VENDOR_PAYMENT"
      ? assertNoDuplicatePayment(prisma, {
          organizationId: session.organizationId,
          transactionType: isCustomerPay ? "INCOME" : "EXPENSE",
          partyId: partyIdForGuard,
          amount: paymentAmountNum,
          date: effectivePaymentDate,
          reference,
          allowDuplicate: Boolean(body.allowDuplicate),
        })
      : Promise.resolve(),
    prisma.payment.findFirst({
      where: orgWhere(session, { amount: paymentAmountNum, reference: reference || null, invoice: invoiceNumber, createdAt: { gte: new Date(Date.now() - 10_000) } }),
    }),
  ]);
  if (dup) return { success: true, message: "Payment processed successfully", payment: dup };

  if (enableAllocation) {
    const result = await processPaymentWithAllocation(
      prisma, invoiceNumber, paymentAmountNum, paymentType, paymentMethod || "CASH",
      reference, description, paymentDate, debitAccount.id, creditAccount.id, session.organizationId
    );
    await audit(session, req, "payment.processed", "Payment", result.payment.id, { invoiceNumber, amount: paymentAmountNum, paymentType, reference, allocation: true });
    return { success: true, message: "Payment processed successfully with automatic allocation", payment: result.payment, invoice: result.invoice, allocation: result.allocation };
  }

  const { addCustomerTransaction, addVendorTransaction } = await import("@/lib/server/ledger");
  const isCust = paymentType === "CUSTOMER_PAYMENT";
  const result = await prisma.$transaction(
    async (tx) => {
      const before = await calculateInvoicePaymentStatus(tx, invoiceNumber, money(invoice.totalAmount), session.organizationId, invoice.id);
      const rem = Math.max(0, before.remainingAmount);
      const applyAmt = Math.min(paymentAmountNum, rem);

      const payment = await tx.payment.create({
        data: orgData(session, {
          transactionType: isCust ? "INCOME" : "EXPENSE",
          category: isCust ? "Customer Payment" : "Vendor Payment",
          date: effectivePaymentDate,
          amount: paymentAmountNum,
          fromPartyType: isCust ? "CUSTOMER" : "US",
          fromCustomerId: isCust ? invoice.customerId : null,
          fromCustomer: isCust ? invoice.customer?.CompanyName || "" : "",
          toPartyType: isCust ? "US" : "VENDOR",
          toVendorId: isCust ? null : invoice.vendorId,
          toVendor: isCust ? "" : invoice.vendor?.CompanyName || "",
          mode: paymentMethod || "CASH",
          reference,
          invoice: invoiceNumber,
          description: description || `Payment for invoice ${invoiceNumber}`,
        }),
      });
      if (isCust) {
        if (!invoice.customerId) throw new Error("This invoice is not associated with a customer");
        await addCustomerTransaction(tx, invoice.customerId, "CREDIT", applyAmt, description || `Payment for invoice ${invoiceNumber}`, reference, invoiceNumber, paymentDate, session.organizationId, { paymentId: payment.id, invoiceId: invoice.id });
        const over = Math.max(0, paymentAmountNum - rem);
        if (over > 0) await addCustomerTransaction(tx, invoice.customerId, "CREDIT", over, `Overpayment credit for invoice ${invoiceNumber}`, `CREDIT-${invoiceNumber}`, invoiceNumber, paymentDate, session.organizationId, { invoiceId: invoice.id });
      } else if (paymentType === "VENDOR_PAYMENT") {
        if (!invoice.vendorId) throw new Error("This invoice is not associated with a vendor");
        await addVendorTransaction(tx, invoice.vendorId, "CREDIT", paymentAmountNum, description || `Payment for invoice ${invoiceNumber}`, reference, invoiceNumber, paymentDate, session.organizationId, { paymentId: payment.id, invoiceId: invoice.id });
      }
      if (applyAmt > 0) await tx.paymentAllocation.create({ data: { organizationId: session.organizationId, paymentId: payment.id, invoiceId: invoice.id, amount: applyAmt } });
      await createJournalEntryForPaymentProcess(payment, { paymentAmount: paymentAmountNum, paymentType, description, paymentDate, debitAccountId: debitAccount.id, creditAccountId: creditAccount.id, reference }, { id: invoice.id, invoiceNumber: invoice.invoiceNumber }, session.organizationId, tx);

      const paymentStatus = await calculateInvoicePaymentStatus(tx, invoiceNumber, money(invoice.totalAmount), session.organizationId, invoice.id);
      await tx.invoice.update({ where: { organizationId_invoiceNumber: { organizationId: session.organizationId, invoiceNumber } }, data: { status: paymentStatus.status } });
      return { payment, paymentStatus };
    },
    { timeout: 30000, maxWait: 10000 }
  );

  await audit(session, req, "payment.processed", "Payment", result.payment.id, { invoiceNumber, amount: paymentAmountNum, paymentType, reference });
  return { success: true, message: "Payment processed successfully", payment: result.payment, invoice: { invoiceNumber: invoice.invoiceNumber, ...result.paymentStatus } };
}

// ─── Excel Imports (Bulk Payments & Vendor Excel) ────────────────────────────

export async function importBulkPaymentsExcel(session: SessionPayload, rows: Record<string, unknown>[]) {
  const candidateRefs = Array.from(
    new Set(
      rows
        .map((row) => {
          const refRaw = getExcelField(row, ["reference", "ref", "ref."]);
          return refRaw !== undefined ? String(refRaw).trim() : "";
        })
        .filter(Boolean)
    )
  );
  const [accounts, lockDate, nextJeStr, existingRefRows] = await Promise.all([
    prisma.chartOfAccount.findMany({ where: orgWhere(session, { isActive: true }), select: { id: true, accountName: true, category: true } }),
    getAccountingLockDate(session.organizationId),
    nextJournalEntryNumber(prisma, session.organizationId),
    candidateRefs.length > 0
      ? prisma.payment.findMany({ where: orgWhere(session, { reference: { in: candidateRefs } }), select: { id: true, reference: true } })
      : Promise.resolve([]),
  ]);
  const existingRefMap = new Map<string, number>();
  for (const r of existingRefRows) {
    if (r.reference) existingRefMap.set(r.reference, r.id);
  }
  let nextSeq = Number(nextJeStr.split("-")[1]);
  const results: Array<{ row: number; success: boolean; message?: string; amount?: number; category?: string; type?: string; journalEntry?: string }> = [];

  for (let i = 0; i < rows.length; i++) {
    const excelRow = i + 2;
    const row = rows[i];
    const typeRaw = getExcelField(row, ["transaction type", "type", "txn type"]);
    const catRaw = getExcelField(row, ["category", "cat"]);
    const dateRaw = getExcelField(row, ["date", "transaction date"]);
    const amountRaw = getExcelField(row, ["amount", "value"]);
    const methodRaw = getExcelField(row, ["payment method", "method", "mode"]);
    const refRaw = getExcelField(row, ["reference", "ref", "ref."]);
    const descRaw = getExcelField(row, ["description", "desc", "note", "notes"]);
    if ([typeRaw, catRaw, dateRaw, amountRaw, methodRaw, refRaw, descRaw].every((v) => v === undefined || v === null || v === "")) continue;

    const typeStr = typeRaw !== undefined ? String(typeRaw).trim() : "";
    const txType = EXCEL_TYPE_MAP[typeStr.toLowerCase()];
    const category = catRaw !== undefined ? String(catRaw).trim() : "";
    const date = parseFlexibleDate(dateRaw);
    const amount = parseAmount(amountRaw);
    const methodStr = methodRaw !== undefined ? String(methodRaw).trim() : "Cash";
    const paymentMethod = EXCEL_MODE_MAP[methodStr.toLowerCase()] || null;
    const reference = refRaw !== undefined ? String(refRaw).trim() : "";
    const description = descRaw !== undefined ? String(descRaw).trim() : "";

    const err = !txType
      ? `Unknown transaction type "${typeStr}"`
      : txType !== "EXPENSE" && txType !== "INCOME"
        ? `Only Income and Expense imports are supported (got "${typeStr}")`
        : !category ? "Missing category"
        : !date ? "Invalid or missing date"
        : isDateLocked(date, lockDate) ? `Accounting period locked through ${lockDate}`
        : amount === null || amount <= 0 ? "Invalid or missing amount"
        : !paymentMethod ? `Unknown payment method "${methodStr}"` : null;
    if (err) {
      results.push({ row: excelRow, success: false, message: err });
      continue;
    }

    const catAcc = findCategoryAccount(accounts, category, txType === "EXPENSE" ? "Expense" : "Revenue");
    const cashAcc = findCashOrBankAccount(accounts, paymentMethod!);
    if (!catAcc || !cashAcc) {
      results.push({ row: excelRow, success: false, message: `Could not resolve chart of accounts for category "${category}" (payment method ${paymentMethod}). Make sure that account exists in your Chart of Accounts.` });
      continue;
    }

    if (reference) {
      const dupId = existingRefMap.get(reference);
      if (dupId !== undefined) {
        results.push({ row: excelRow, success: false, message: `Reference "${reference}" already exists on Transaction #${dupId}. References must be unique.` });
        continue;
      }
    }

    let inserted = false;
    let lastError = "";
    for (let attempt = 0; attempt < 5 && !inserted; attempt++) {
      const seq = nextSeq + attempt;
      const entryNumber = `JE-${String(seq).padStart(4, "0")}`;
      try {
        await prisma.$transaction(
          async (tx) => {
            const payment = await tx.payment.create({
              data: orgData(session, {
                transactionType: txType as any, category, date: date!, amount: amount!,
                fromPartyType: "US", toPartyType: "US", mode: paymentMethod as any,
                reference: reference || null, invoice: null, description: description || null, fromCustomer: "Us", toVendor: "Us",
              }),
            });
            await createBalancedPaymentJE(tx, {
              organizationId: session.organizationId, entryNumber, date: date!, category,
              description: `Payment: ${category} - ${description || "No description"}`,
              reference: reference || `Payment-${payment.id}`, amount: amount!,
              debitAccountId: txType === "EXPENSE" ? catAcc.id : cashAcc.id,
              creditAccountId: txType === "EXPENSE" ? cashAcc.id : catAcc.id,
            });
            return payment.id;
          },
          { timeout: 30_000, maxWait: 15_000 }
        ).then((paymentId) => {
          if (reference) existingRefMap.set(reference, paymentId);
        });
        inserted = true;
        nextSeq = seq + 1;
        results.push({ row: excelRow, success: true, amount: amount!, category, type: txType, journalEntry: entryNumber });
      } catch (e: any) {
        lastError = e?.message || "Unknown error";
        if (e?.code !== "P2002") break;
      }
    }
    if (!inserted) results.push({ row: excelRow, success: false, message: lastError || "Failed to insert payment" });
  }

  const imported = results.filter((r) => r.success).length;
  return { success: true, summary: { processed: results.length, imported, failed: results.length - imported }, results };
}

export async function importVendorPaymentsExcel(session: SessionPayload, vendorId: number, rows: Record<string, unknown>[]) {
  const vendor = await prisma.vendors.findFirst({ where: orgWhere(session, { id: vendorId }) });
  if (!vendor) throw new HttpError(404, "Vendor not found");

  const [accounts, existingPayments, lockDate, vendorInvoices] = await Promise.all([
    prisma.chartOfAccount.findMany({ where: orgWhere(session, { isActive: true }), select: { id: true, accountName: true, category: true } }),
    prisma.payment.findMany({ where: orgWhere(session, { toVendorId: vendorId, transactionType: "EXPENSE" }), select: { date: true, amount: true } }),
    getAccountingLockDate(session.organizationId),
    prisma.invoice.findMany({
      where: orgWhere(session, { vendorId, profile: "Vendor" }),
      orderBy: [{ invoiceDate: "desc" }, { id: "desc" }],
      select: { id: true, invoiceNumber: true, vendorId: true, organizationId: true, invoiceDate: true },
    }),
  ]);
  const fpKey = (d: Date, amt: number) => `${format(d, "yyyy-MM-dd")}|${Math.round(amt * 100)}`;
  const recorded = new Set(existingPayments.map((p) => fpKey(p.date, money(p.amount))));
  const results: Array<{ row: number; success: boolean; skipped?: boolean; invoiceNumber?: string; amount?: number; message?: string }> = [];

  for (let i = 0; i < rows.length; i++) {
    const excelRow = i + 2;
    const row = rows[i];
    const amountRaw = getExcelField(row, ["payment amount", "amount", "payment"]);
    const dateRaw = getExcelField(row, ["payment date", "date"]);
    const methodRaw = getExcelField(row, ["payment method", "method", "mode"]);
    const descRaw = getExcelField(row, ["description", "desc", "note"]);
    if (amountRaw === undefined && dateRaw === undefined && !methodRaw && !descRaw) continue;

    const paymentAmount = parseAmount(amountRaw);
    const paymentDate = parseFlexibleDate(dateRaw);
    if (!paymentAmount || paymentAmount <= 0) {
      results.push({ row: excelRow, success: false, message: "Invalid or missing payment amount" });
      continue;
    }
    if (!paymentDate) {
      results.push({ row: excelRow, success: false, message: "Invalid or missing payment date" });
      continue;
    }
    if (isDateLocked(paymentDate, lockDate)) {
      results.push({ row: excelRow, success: false, message: `Accounting period locked through ${lockDate}` });
      continue;
    }

    const paymentMethod = normalizePaymentMethod(methodRaw != null ? String(methodRaw) : "Cash");
    const description = descRaw != null ? String(descRaw).trim() : "";
    const fp = fpKey(paymentDate, paymentAmount);
    if (recorded.has(fp)) {
      results.push({ row: excelRow, success: true, skipped: true, message: "Skipped: a vendor payment with this date and amount already exists", amount: paymentAmount });
      continue;
    }

    const dayStart = new Date(paymentDate);
    dayStart.setHours(0, 0, 0, 0);
    const invoice = vendorInvoices.find((inv) => inv.invoiceDate < dayStart) ?? null;
    if (!invoice || invoice.vendorId !== vendorId || invoice.organizationId !== session.organizationId) {
      results.push({ row: excelRow, success: false, message: "No vendor invoice found with invoice date before this payment date" });
      continue;
    }

    const accountIds = resolveVendorPaymentAccountIds(accounts as ChartAccountRow[], paymentMethod);
    if (!accountIds) {
      results.push({ row: excelRow, success: false, message: "Could not resolve chart of accounts (Accounts Payable / cash or bank)" });
      continue;
    }

    try {
      await processPaymentWithAllocation(
        prisma, invoice.invoiceNumber, paymentAmount, "VENDOR_PAYMENT", paymentMethod, invoice.invoiceNumber,
        description || undefined, format(paymentDate, "yyyy-MM-dd"), accountIds.debitAccountId, accountIds.creditAccountId, session.organizationId
      );
      recorded.add(fp);
      results.push({ row: excelRow, success: true, skipped: false, invoiceNumber: invoice.invoiceNumber, amount: paymentAmount });
    } catch (e) {
      results.push({ row: excelRow, success: false, message: e instanceof Error ? e.message : "Failed to process payment" });
    }
  }

  const importedCount = results.filter((r) => r.success && !r.skipped).length;
  if (importedCount > 0) {
    try {
      await syncPartyInvoiceStatuses(prisma, session.organizationId, "vendor", vendorId);
    } catch (syncErr) {
      console.error("Error syncing vendor invoice statuses after Excel import:", syncErr);
    }
  }

  return {
    success: true,
    vendorId,
    vendorName: vendor.CompanyName,
    summary: {
      processed: results.length,
      imported: importedCount,
      skipped: results.filter((r) => r.skipped).length,
      failed: results.filter((r) => !r.success).length,
    },
    results,
  };
}

// ─── Vendor Auto-Pay Route Factory ───────────────────────────────────────────

export function createVendorAutoPayHandler(
  runner: (db: PrismaClient, vendorId: number, options?: VendorBulkAutoPayOptions) => Promise<{ ok: true; data: VendorBulkAutoPayResult } | { ok: false; status: number; error: string }>,
  errorMessage: string
) {
  return createHandler({ permission: "manage_billing", errorMessage }, async ({ req, session }) => {
    const body = await req.json().catch(() => ({}));
    const vendorId = parseInt(String(body.vendorId ?? ""), 10);
    if (!Number.isFinite(vendorId)) throw new HttpError(400, "Valid vendorId is required");
    const vendor = await prisma.vendors.findFirst({ where: orgWhere(session, { id: vendorId }) });
    if (!vendor) throw new HttpError(404, "Vendor not found");
    const outcome = await runner(prisma, vendorId, { organizationId: session.organizationId });
    if (!outcome.ok) throw new HttpError(outcome.status, outcome.error);
    return ok(outcome.data);
  });
}

// ─── Maintenance: Backfill JEs & Fix Duplicate References ────────────────────

export async function backfillMissingPaymentJournalEntries(session: SessionPayload) {
  const organizationId = session.organizationId;
  const [accounts, payments, journalEntries] = await Promise.all([
    prisma.chartOfAccount.findMany({ where: orgWhere(session), select: { id: true, code: true, accountName: true, category: true } }),
    prisma.payment.findMany({ where: orgWhere(session), orderBy: { id: "asc" } }),
    prisma.journalEntry.findMany({ where: orgWhere(session), select: { id: true, entryNumber: true, reference: true, totalDebit: true } }),
  ]);

  const jeByRef = new Map<string, typeof journalEntries>();
  let seq = 1;
  for (const je of journalEntries) {
    const key = (je.reference ?? "").trim();
    if (key) {
      const list = jeByRef.get(key) ?? [];
      list.push(je);
      jeByRef.set(key, list);
    }
    const m = /\d+/.exec(je.entryNumber);
    if (m) seq = Math.max(seq, parseInt(m[0], 10) + 1);
  }

  const missing = payments.filter((p) => {
    if (jeByRef.has(`Payment-${p.id}`) || jeByRef.has(`PAY-${p.id}`)) return false;
    const bankRef = (p.reference ?? "").trim();
    return !(bankRef ? jeByRef.get(bankRef) : undefined)?.some((je) => Math.abs(money(je.totalDebit) - money(p.amount)) < 0.009);
  });
  if (missing.length === 0) return { success: true, message: "All transactions already have linked journal entries.", backfilledCount: 0 };

  for (let i = 0; i < missing.length; i += 4) {
    await Promise.all(
      missing.slice(i, i + 4).map(async (p) => {
        const cashOrBank = findCashOrBankAccount(accounts, p.mode || "CASH") ?? accounts.find((a) => a.category === "Asset");
        const isCust = p.fromCustomerId != null || p.category === "Customer Payment" || p.fromPartyType === "CUSTOMER" || p.transactionType === "INCOME";
        const isVen = p.toVendorId != null || p.category === "Vendor Payment" || p.toPartyType === "VENDOR";

        let debitAcc: ChartAccountLike | undefined;
        let creditAcc: ChartAccountLike | undefined;
        if (isCust) {
          debitAcc = cashOrBank;
          creditAcc = accounts.find((a) => a.accountName === "Accounts Receivable" || a.code === "1030") ?? accounts.find((a) => a.category === "Asset" && a.id !== cashOrBank?.id) ?? findCategoryAccount(accounts, p.category, "Revenue", true);
        } else if (isVen) {
          debitAcc = accounts.find((a) => a.accountName === "Accounts Payable" || a.code === "2010") ?? accounts.find((a) => a.category === "Liability") ?? findCategoryAccount(accounts, p.category, "Expense", true);
          creditAcc = cashOrBank;
        } else if (p.transactionType === "TRANSFER") {
          debitAcc = accounts.find((a) => a.category === "Asset" && a.id !== cashOrBank?.id) ?? cashOrBank;
          creditAcc = cashOrBank;
        } else {
          debitAcc = findCategoryAccount(accounts, p.category, "Expense", true);
          creditAcc = cashOrBank;
        }

        const cat = p.category || "General";
        await createBalancedPaymentJE(prisma, {
          organizationId, entryNumber: `JE-${String(seq++).padStart(4, "0")}`, date: new Date(p.date), category: cat,
          description: `Payment: ${cat} - ${p.description || "No description"}${p.reference ? ` (Ref: ${p.reference})` : ""}`,
          reference: `Payment-${p.id}`, amount: money(p.amount),
          debitAccountId: debitAcc?.id ?? accounts[0]?.id ?? 1,
          creditAccountId: creditAcc?.id ?? accounts[1]?.id ?? accounts[0]?.id ?? 2,
          includeOrgOnLines: true,
        });
      })
    );
  }

  return { success: true, message: `Successfully backfilled ${missing.length} missing journal entries.`, backfilledCount: missing.length };
}

export async function fixDuplicatePaymentReferences(session: SessionPayload) {
  const payments = await prisma.payment.findMany({ where: orgWhere(session, { reference: { not: null } }), orderBy: { id: "asc" }, select: { id: true, reference: true } });
  const existingRefs = new Set(payments.map((p) => (p.reference ?? "").trim()).filter(Boolean));
  const seenCounts = new Map<string, number>();
  const updatedRecords: Array<{ id: number; oldRef: string; newRef: string }> = [];

  for (const payment of payments) {
    const ref = (payment.reference ?? "").trim();
    if (!ref) continue;
    const count = seenCounts.get(ref) ?? 0;
    seenCounts.set(ref, count + 1);
    if (count === 0) continue;

    let suffix = count;
    let newRef = `${ref}-${suffix}`;
    while (existingRefs.has(newRef)) newRef = `${ref}-${++suffix}`;
    existingRefs.add(newRef);

    await prisma.payment.update({ where: { id: payment.id }, data: { reference: newRef } });
    updatedRecords.push({ id: payment.id, oldRef: ref, newRef });
  }

  return {
    success: true,
    message: `Checked ${payments.length} payments. Updated ${updatedRecords.length} duplicate references.`,
    updatedCount: updatedRecords.length,
    updatedRecords,
  };
}
