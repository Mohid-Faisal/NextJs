import { Country } from "country-state-city";
import { prisma } from "@/lib/prisma";
import { HttpError, ok } from "@/lib/api/handler";
import { assertPeriodOpen } from "@/lib/accounts/accountingGuards";
import type { SessionPayload } from "@/lib/core/auth";
import {
  buildShipmentDebitTransactionLineDescription,
  generateVendorInvoiceNumber,
  money,
  parseListPaging,
} from "@/lib/core/format";
import {
  creditNoteOrgFilter,
  debitNoteOrgFilter,
  orgWhere,
} from "@/lib/core/tenant";
import {
  inferAdjustmentType,
  isCustomerCreditNoteReference,
  isVendorDebitNoteReference,
  normalizeNoteLineDescription,
  parseDateInputAsLocalDate,
} from "@/lib/noteFormats";
import {
  addCustomerTransaction,
  addVendorTransaction,
  createJournalEntryForTransaction,
  lookupVendorRate,
  updateVendorJournalEntry,
} from "@/lib/server/ledger";

export type PartyKind = "customer" | "vendor";

// ─── Pure Voucher-Date & Running-Balance Core (Shared w/ Dashboard & Tests) ──

const AMOUNT_EPS = 0.02;
const DAY_MS = 24 * 60 * 60 * 1000;

export type InvoiceFieldsForDebitVoucher = {
  shipmentDate?: Date;
  invoiceDate?: Date;
};

export type PaymentRowForVoucherDate = {
  id: number;
  date: Date;
  amount: number;
  invoice: string | null;
  reference: string | null;
};

export type LedgerCreditForPaymentMatch = {
  amount: number;
  invoice: string | null;
  reference: string | null;
  createdAt: Date;
};

export type LedgerTxnBase = {
  id?: number;
  type: string;
  amount: number;
  createdAt: Date;
  invoice: string | null;
  reference: string | null;
};

export type LedgerTxnWithVoucher<T extends LedgerTxnBase = LedgerTxnBase> = T & {
  voucherDate: Date;
};

export function debitVoucherDateFromInvoice(
  inv: InvoiceFieldsForDebitVoucher | undefined
): Date | undefined {
  if (!inv) return undefined;
  return inv.shipmentDate ?? inv.invoiceDate ?? undefined;
}

function isWeakPaymentReference(ref: string | null | undefined): boolean {
  if (ref == null) return true;
  const s = String(ref).trim();
  return s.length === 0 || /^0+$/.test(s);
}

function amountsClose(a: number, b: number): boolean {
  return Math.abs(Number(a) - Number(b)) <= AMOUNT_EPS;
}

function closestPaymentDate(rows: PaymentRowForVoucherDate[], anchor: Date): Date {
  const t0 = anchor.getTime();
  let best = rows[0];
  let bestDiff = Math.abs(rows[0].date.getTime() - t0);
  for (let i = 1; i < rows.length; i++) {
    const d = Math.abs(rows[i].date.getTime() - t0);
    if (d < bestDiff) {
      bestDiff = d;
      best = rows[i];
    }
  }
  return best.date;
}

/**
 * Resolve voucher date for a customer CREDIT (INCOME payment) or vendor CREDIT (EXPENSE payment)
 * ledger line using party-scoped Payment rows.
 */
export function resolveCreditPaymentVoucherDate(
  ledger: LedgerCreditForPaymentMatch,
  payments: PaymentRowForVoucherDate[]
): Date | undefined {
  if (payments.length === 0) return undefined;

  // 1) Invoice + amount
  if (ledger.invoice) {
    const m = payments.filter(
      (p) => p.invoice === ledger.invoice && amountsClose(p.amount, ledger.amount)
    );
    if (m.length === 1) return m[0].date;
    if (m.length > 1) return closestPaymentDate(m, ledger.createdAt);
  }

  // 2) Strong reference + amount (or sole ref match)
  const strongRef = !isWeakPaymentReference(ledger.reference);
  if (strongRef) {
    const m = payments.filter(
      (p) => p.reference === ledger.reference && amountsClose(p.amount, ledger.amount)
    );
    if (m.length === 1) return m[0].date;
    if (m.length > 1) return closestPaymentDate(m, ledger.createdAt);

    const byRef = payments.filter((p) => p.reference === ledger.reference);
    if (byRef.length === 1) return byRef[0].date;
  }

  // 3) Strong reference + invoice + amount
  if (ledger.invoice && strongRef) {
    const m = payments.filter(
      (p) =>
        p.invoice === ledger.invoice &&
        p.reference === ledger.reference &&
        amountsClose(p.amount, ledger.amount)
    );
    if (m.length === 1) return m[0].date;
    if (m.length > 1) return closestPaymentDate(m, ledger.createdAt);
  }

  // 4) Sole payment on invoice
  if (ledger.invoice) {
    const byInv = payments.filter((p) => p.invoice === ledger.invoice);
    if (byInv.length === 1) return byInv[0].date;
  }

  // 5) Amount match disambiguated by timestamp
  const byAmt = payments.filter((p) => amountsClose(p.amount, ledger.amount));
  if (byAmt.length === 1) return byAmt[0].date;
  if (byAmt.length > 1) return closestPaymentDate(byAmt, ledger.createdAt);

  // 6) Same invoice: closest amount, then latest date
  if (ledger.invoice) {
    const byInv = payments.filter((p) => p.invoice === ledger.invoice);
    if (byInv.length > 1) {
      const sorted = [...byInv].sort(
        (a, b) => Math.abs(a.amount - ledger.amount) - Math.abs(b.amount - ledger.amount)
      );
      const bestAmt = sorted[0].amount;
      const tied = sorted.filter((p) => Math.abs(p.amount - bestAmt) < AMOUNT_EPS);
      return tied.reduce((a, b) => (a.date > b.date ? a : b)).date;
    }
  }

  // 7) Strong reference only (latest date)
  if (strongRef && ledger.reference) {
    const byRef = payments.filter((p) => p.reference === ledger.reference);
    if (byRef.length > 0) {
      return byRef.reduce((a, b) => (a.date > b.date ? a : b)).date;
    }
  }

  // 8) Closest amount among all fetched payments
  const sorted = [...payments].sort(
    (a, b) => Math.abs(a.amount - ledger.amount) - Math.abs(b.amount - ledger.amount)
  );
  return sorted[0]?.date;
}

export function computePartyVoucherDate(
  tx: LedgerTxnBase,
  ctx: {
    notesDateMap: Map<string, Date>;
    invoicesMap: Map<string, InvoiceFieldsForDebitVoucher>;
    paymentsForVoucher: PaymentRowForVoucherDate[];
  }
): Date {
  let voucherDate = tx.createdAt;
  const fromNote = Boolean(tx.reference && ctx.notesDateMap.has(tx.reference));
  if (tx.reference) {
    const noteDate = ctx.notesDateMap.get(tx.reference);
    if (noteDate) voucherDate = noteDate;
  }

  if (tx.type === "CREDIT") {
    if (!fromNote) {
      const paymentDate = resolveCreditPaymentVoucherDate(
        {
          amount: tx.amount,
          invoice: tx.invoice,
          reference: tx.reference,
          createdAt: tx.createdAt,
        },
        ctx.paymentsForVoucher
      );
      if (paymentDate) voucherDate = paymentDate;
    }
  } else if (tx.type === "DEBIT" && tx.invoice && !fromNote) {
    const vd = debitVoucherDateFromInvoice(ctx.invoicesMap.get(tx.invoice));
    if (vd) voucherDate = vd;
  }

  return voucherDate;
}

export function computeVendorLedgerVoucherDate(
  transaction: LedgerTxnBase,
  ctx: {
    debitNotesMap: Map<string, Date>;
    invoicesMap: Map<string, InvoiceFieldsForDebitVoucher>;
    paymentsForVoucher: PaymentRowForVoucherDate[];
  }
): Date {
  return computePartyVoucherDate(transaction, {
    notesDateMap: ctx.debitNotesMap,
    invoicesMap: ctx.invoicesMap,
    paymentsForVoucher: ctx.paymentsForVoucher,
  });
}

export function isStartingBalanceRef(ref: string | null | undefined): boolean {
  return Boolean(ref?.startsWith("STARTING-BALANCE"));
}

/**
 * Signed balance change:
 * - Customer: CREDIT increases balance (reduces AR), DEBIT decreases balance (negative = owes us).
 * - Vendor: DEBIT increases balance (positive = we owe them), CREDIT decreases balance (we pay them).
 */
export function signedLedgerDelta(
  party: PartyKind,
  txType: string,
  amount: number
): number {
  const amt = money(amount);
  if (party === "customer") return txType === "CREDIT" ? amt : -amt;
  return txType === "DEBIT" ? amt : -amt;
}

export function compareVoucherChronological(
  party: PartyKind,
  a: LedgerTxnWithVoucher,
  b: LedgerTxnWithVoucher,
  includeCreatedAt = true
): number {
  void party;
  const aStart = isStartingBalanceRef(a.reference);
  const bStart = isStartingBalanceRef(b.reference);
  if (aStart && !bStart) return -1;
  if (!aStart && bStart) return 1;

  const dateDiff = a.voucherDate.getTime() - b.voucherDate.getTime();
  if (dateDiff !== 0) return dateDiff;

  // On the same day, order DEBIT (bill/shipment) before CREDIT (payment) for both
  // customers and vendors so running balances increase on the bill and settle on payment.
  if (a.type !== b.type) {
    if (a.type === "DEBIT" && b.type === "CREDIT") return -1;
    if (a.type === "CREDIT" && b.type === "DEBIT") return 1;
  }

  if (includeCreatedAt) {
    const timeDiff = a.createdAt.getTime() - b.createdAt.getTime();
    if (timeDiff !== 0) return timeDiff;
  }

  if (a.invoice && b.invoice) {
    const invA = parseInt(a.invoice, 10);
    const invB = parseInt(b.invoice, 10);
    if (!Number.isNaN(invA) && !Number.isNaN(invB)) {
      if (invA !== invB) return invA - invB;
    } else {
      const invCmp = a.invoice.localeCompare(b.invoice);
      if (invCmp !== 0) return invCmp;
    }
  }
  return (a.id ?? 0) - (b.id ?? 0);
}

export function compareDisplayOrder(
  a: LedgerTxnWithVoucher,
  b: LedgerTxnWithVoucher,
  sortOrder: "asc" | "desc",
  party: PartyKind = "customer"
): number {
  const cmp = compareVoucherChronological(party, a, b, true);
  return sortOrder === "desc" ? -cmp : cmp;
}

export function computeRunningBalances<T extends LedgerTxnBase & { id: number }>(
  party: PartyKind,
  chronological: T[]
): {
  balanceByTxId: Map<number, { previousBalance: number; newBalance: number }>;
  finalBalance: number;
  updates: Array<{ id: number; previousBalance: number; newBalance: number }>;
} {
  const startingTx = chronological.find((t) => isStartingBalanceRef(t.reference));
  let running = startingTx
    ? signedLedgerDelta(party, startingTx.type, startingTx.amount)
    : 0;

  const balanceByTxId = new Map<number, { previousBalance: number; newBalance: number }>();
  const updates: Array<{ id: number; previousBalance: number; newBalance: number }> = [];

  if (startingTx) {
    const entry = { id: startingTx.id, previousBalance: 0, newBalance: running };
    balanceByTxId.set(startingTx.id, { previousBalance: 0, newBalance: running });
    updates.push(entry);
  }

  for (const t of chronological) {
    if (isStartingBalanceRef(t.reference)) continue;
    const previousBalance = running;
    const newBalance = previousBalance + signedLedgerDelta(party, t.type, t.amount);
    running = newBalance;
    balanceByTxId.set(t.id, { previousBalance, newBalance });
    updates.push({ id: t.id, previousBalance, newBalance });
  }

  return { balanceByTxId, finalBalance: running, updates };
}

export function computePartyNetAsOf(
  party: PartyKind,
  sortedChronological: LedgerTxnWithVoucher[],
  endExclusive: Date
): number {
  const startingTx = sortedChronological.find((t) => isStartingBalanceRef(t.reference));
  let running = startingTx
    ? signedLedgerDelta(party, startingTx.type, startingTx.amount)
    : 0;

  for (const t of sortedChronological) {
    if (isStartingBalanceRef(t.reference) || t.voucherDate >= endExclusive) continue;
    running += signedLedgerDelta(party, t.type, t.amount);
  }
  return running;
}

// ─── Shared DB Helpers (Search, Self-Heal, Voucher Context, Metrics) ─────────

const isAdjText = (desc?: string | null) =>
  /^(Adjustment|Credit Note|Debit Note)\s*:/i.test(desc || "");

const isPartyNoteRef = (party: PartyKind, ref?: string | null) =>
  party === "customer"
    ? isCustomerCreditNoteReference(ref)
    : isVendorDebitNoteReference(ref);

async function buildPartySearchWhere(
  party: PartyKind,
  session: SessionPayload,
  partyId: number,
  search: string
) {
  const idField = party === "customer" ? "customerId" : "vendorId";
  const where: Record<string, any> = orgWhere(session, { [idField]: partyId });
  const trimmed = search.trim();
  if (!trimmed) return where;

  const searchAsNumber = parseFloat(trimmed);
  const searchLower = trimmed.toLowerCase();
  const matchingCountryCodes = Country.getAllCountries()
    .filter(
      (c) =>
        c.name.toLowerCase().includes(searchLower) ||
        c.isoCode.toLowerCase().includes(searchLower)
    )
    .map((c) => c.isoCode);

  const invOr: any[] = [{ destination: { contains: search } }];
  if (matchingCountryCodes.length > 0) invOr.push({ destination: { in: matchingCountryCodes } });
  const matchingInvoices = await prisma.invoice.findMany({
    where: orgWhere(session, { OR: invOr }),
    select: { invoiceNumber: true },
  });
  const matchingInvoiceNumbers = matchingInvoices.map((i) => i.invoiceNumber);

  const conditions: any[] = [
    { description: { contains: search } },
    { reference: { contains: search } },
  ];
  if (!Number.isNaN(searchAsNumber)) {
    conditions.push({
      amount: { gte: searchAsNumber * 0.99, lte: searchAsNumber * 1.01 },
    });
  }
  if (matchingInvoiceNumbers.length > 0) {
    conditions.push({ invoice: { in: matchingInvoiceNumbers } });
  }
  where.OR = conditions;
  return where;
}

async function recomputeAndPersistSimpleBalance(
  party: PartyKind,
  session: SessionPayload,
  partyId: number
): Promise<number> {
  const txModel = (party === "customer" ? prisma.customerTransaction : prisma.vendorTransaction) as any;
  const partyModel = (party === "customer" ? prisma.customers : prisma.vendors) as any;
  const idField = party === "customer" ? "customerId" : "vendorId";

  const remaining = await txModel.findMany({
    where: orgWhere(session, { [idField]: partyId }),
    orderBy: { createdAt: "asc" },
    select: { id: true, type: true, amount: true, reference: true, createdAt: true, invoice: true },
  });
  const { finalBalance } = computeRunningBalances(party, remaining);
  await partyModel.update({ where: { id: partyId }, data: { currentBalance: finalBalance } });
  return finalBalance;
}

async function healPartyNoteTransactions(
  party: PartyKind,
  session: SessionPayload,
  partyId: number
) {
  const isCust = party === "customer";
  const txModel = (isCust ? prisma.customerTransaction : prisma.vendorTransaction) as any;
  const idField = isCust ? "customerId" : "vendorId";
  const notes: any[] = isCust
    ? await prisma.creditNote.findMany({
        where: { ...creditNoteOrgFilter(session), customerId: partyId },
        include: { invoice: { select: { invoiceNumber: true } } },
      })
    : await prisma.debitNote.findMany({
        where: { ...debitNoteOrgFilter(session), vendorId: partyId },
        include: { bill: { select: { invoiceNumber: true } } },
      });
  if (notes.length === 0) return;

  const numField = isCust ? "creditNoteNumber" : "debitNoteNumber";
  const refs = notes.map((n) => n[numField]).filter(Boolean);
  const existingTxs: any[] = await txModel.findMany({
    where: orgWhere(session, { [idField]: partyId, reference: { in: refs } }),
    select: { id: true, reference: true, type: true, amount: true, invoice: true },
  });
  const existingByRef = new Map(existingTxs.map((t) => [t.reference!, t]));

  for (const n of notes) {
    const amt = Math.abs(Number(n.amount) || 0);
    const ref: string | undefined = n[numField];
    if (amt <= 0 || !ref) continue;

    const existingTx = existingByRef.get(ref);
    const inferredType: "DEBIT" | "CREDIT" =
      n.type === "DEBIT" || n.type === "CREDIT"
        ? n.type
        : inferAdjustmentType({
            noteType: n.type,
            reference: ref,
            description: n.description,
            transactionType:
              existingTx?.type === "DEBIT" || existingTx?.type === "CREDIT"
                ? existingTx.type
                : null,
            fallback: isCust ? "CREDIT" : "DEBIT",
          });
    const expectedInv = isCust
      ? n.invoice?.invoiceNumber || null
      : n.bill?.invoiceNumber || (n.billId ? `Bill ${n.billId}` : null);
    const expectedDesc =
      n.description ||
      normalizeNoteLineDescription(inferredType === "DEBIT" ? "debit" : "credit", "", ref);

    if (!existingTx) {
      await txModel.create({
        data: {
          organizationId: session.organizationId,
          [idField]: partyId,
          type: inferredType,
          amount: amt,
          description: expectedDesc,
          reference: ref,
          invoice: expectedInv,
          previousBalance: 0,
          newBalance: signedLedgerDelta(party, inferredType, amt),
          createdAt: n.date || n.createdAt,
        },
      });
    } else if (
      existingTx.type !== inferredType ||
      Math.abs(Number(existingTx.amount) - amt) > 0.01 ||
      (!existingTx.invoice && expectedInv)
    ) {
      await txModel.update({
        where: { id: existingTx.id },
        data: {
          type: inferredType,
          amount: amt,
          ...(expectedInv && !existingTx.invoice ? { invoice: expectedInv } : {}),
        },
      });
    }
  }
}

function dedupeDebitTransactions(
  party: PartyKind,
  rows: Array<{ id: number; invoice: string | null; reference: string | null; description: string | null }>
) {
  const seenInv = new Set<string>();
  const seenAdj = new Set<string>();
  const duplicateIds: number[] = [];

  for (const t of rows) {
    if (isPartyNoteRef(party, t.reference) || isPartyNoteRef(party, t.invoice) || isAdjText(t.description)) {
      const adjRef = t.reference || t.invoice;
      if (adjRef) {
        if (seenAdj.has(adjRef)) duplicateIds.push(t.id);
        else seenAdj.add(adjRef);
      }
      continue;
    }
    const key = t.invoice || t.reference;
    if (!key || isStartingBalanceRef(key)) continue;
    if (seenInv.has(key)) duplicateIds.push(t.id);
    else seenInv.add(key);
    if (t.reference) seenInv.add(t.reference);
    if (t.invoice) seenInv.add(t.invoice);
  }
  return { duplicateIds, seenInv };
}

async function cleanOrphanPartyTransactions(
  party: PartyKind,
  session: SessionPayload,
  partyId: number
): Promise<number[]> {
  const isCust = party === "customer";
  const txModel = (isCust ? prisma.customerTransaction : prisma.vendorTransaction) as any;
  const idField = isCust ? "customerId" : "vendorId";
  const allTxs: Array<{
    id: number;
    invoice: string | null;
    reference: string | null;
    type: string;
    description: string | null;
  }> = await txModel.findMany({
    where: orgWhere(session, { [idField]: partyId }),
    select: { id: true, invoice: true, reference: true, type: true, description: true },
  });

  const stripPrefix = (ref: string) =>
    isCust ? ref.replace(/^REFUND-/, "") : ref.replace(/^(ADJUST|REFUND)-/, "");

  const candInvNums = Array.from(
    new Set(
      allTxs
        .map((t) =>
          t.reference && (t.reference.startsWith("REFUND-") || (!isCust && t.reference.startsWith("ADJUST-")))
            ? stripPrefix(t.reference)
            : t.invoice || t.reference
        )
        .filter(
          (n): n is string =>
            typeof n === "string" &&
            n.trim().length > 0 &&
            !isStartingBalanceRef(n) &&
            !isPartyNoteRef(party, n)
        )
    )
  );

  const candInvoices = candInvNums.length
    ? await prisma.invoice.findMany({
        where: orgWhere(
          session,
          isCust
            ? { invoiceNumber: { in: candInvNums } }
            : { vendorId: partyId, invoiceNumber: { in: candInvNums } }
        ),
        select: { invoiceNumber: true, customerId: true },
      })
    : [];
  const invCustomerMap = new Map(candInvoices.map((i) => [i.invoiceNumber, i.customerId]));
  const existingInvSet = new Set(
    candInvoices
      .filter((i) => (isCust ? i.customerId === partyId : true))
      .map((i) => i.invoiceNumber)
  );

  const trackingIds = Array.from(
    new Set(
      allTxs
        .map((t) => t.description?.match(/Tracking:\s*([^\s|]+)/i)?.[1])
        .filter((x): x is string => Boolean(x))
    )
  );
  const existingShipments = trackingIds.length
    ? await prisma.shipment.findMany({
        where: orgWhere(session, { trackingId: { in: trackingIds } }),
        select: { trackingId: true },
      })
    : [];
  const existingShipSet = new Set(existingShipments.map((s) => s.trackingId).filter(Boolean));

  const orphanIds: number[] = [];
  for (const t of allTxs) {
    if (
      isStartingBalanceRef(t.reference) ||
      isPartyNoteRef(party, t.reference) ||
      isPartyNoteRef(party, t.invoice) ||
      isAdjText(t.description)
    ) {
      continue;
    }

    const isRefundOrAdjust =
      t.reference?.startsWith("REFUND-") ||
      (!isCust && t.reference?.startsWith("ADJUST-")) ||
      (isCust ? /Refund for deleted shipment/i : /deleted shipment/i).test(t.description || "");

    if (isRefundOrAdjust) {
      const invNum = t.reference ? stripPrefix(t.reference) : t.invoice;
      if (!invNum || !existingInvSet.has(invNum)) orphanIds.push(t.id);
      continue;
    }

    if (t.type === "DEBIT") {
      const invNum = t.invoice || t.reference;
      let exists = false;
      if (invNum) {
        if (isCust && invCustomerMap.has(invNum)) {
          const ownerId = invCustomerMap.get(invNum);
          if (ownerId && ownerId !== partyId) {
            orphanIds.push(t.id);
            continue;
          }
          if (ownerId === partyId) exists = true;
        } else if (!isCust && existingInvSet.has(invNum)) {
          exists = true;
        }
      }
      if (!exists) {
        const trk = t.description?.match(/Tracking:\s*([^\s|]+)/i)?.[1];
        if (trk && existingShipSet.has(trk)) exists = true;
      }
      if (!exists) orphanIds.push(t.id);
    }
  }

  if (orphanIds.length > 0) {
    await txModel.deleteMany({ where: { id: { in: orphanIds } } });
  }
  return orphanIds;
}

async function healCustomerLedger(
  session: SessionPayload,
  customerId: number,
  partyObj: { currentBalance: number }
) {
  try {
    // 1. Evict hijacked Vendor invoices mistakenly tied to this customer
    const debitTxs = await prisma.customerTransaction.findMany({
      where: orgWhere(session, { customerId, type: "DEBIT" }),
      orderBy: { id: "asc" },
      select: { id: true, invoice: true, reference: true, amount: true, description: true },
    });
    const candInvNos = Array.from(
      new Set(
        debitTxs
          .filter(
            (t) =>
              !isCustomerCreditNoteReference(t.reference) &&
              !isCustomerCreditNoteReference(t.invoice) &&
              !isAdjText(t.description)
          )
          .flatMap((t) => [t.invoice, t.reference])
          .filter((v): v is string => Boolean(v && !isStartingBalanceRef(v)))
      )
    );
    const [hijacked, referenced] = await Promise.all([
      prisma.invoice.findMany({
        where: orgWhere(session, { customerId, profile: "Vendor" }),
        include: { shipment: true },
      }),
      candInvNos.length > 0
        ? prisma.invoice.findMany({
            where: orgWhere(session, { invoiceNumber: { in: candInvNos }, profile: "Vendor" }),
            include: { shipment: true },
          })
        : Promise.resolve([]),
    ]);

    const corruptedMap = new Map([...hijacked, ...referenced].map((i) => [i.id, i]));
    if (corruptedMap.size > 0) {
      const vendorInvNumbers: string[] = [];
      for (const vInv of corruptedMap.values()) {
        vendorInvNumbers.push(vInv.invoiceNumber);
        let resolvedVendorId = vInv.vendorId;
        if (!resolvedVendorId && vInv.shipment?.vendor) {
          const mv = await prisma.vendors.findFirst({
            where: orgWhere(session, { CompanyName: { equals: String(vInv.shipment.vendor).trim() } }),
            select: { id: true },
          });
          if (mv) resolvedVendorId = mv.id;
        }

        let correctedAmt = Number(vInv.totalAmount) || 0;
        if (vInv.shipment) {
          const s = vInv.shipment;
          const totalCost = Number(s.totalCost) || 0;
          let vCost = 0;
          if (s.manualRate && Number(s.cos) > 0) vCost = Math.round(Number(s.cos));
          else if (s.calculatedValues) {
            try {
              const calc =
                typeof s.calculatedValues === "string"
                  ? JSON.parse(s.calculatedValues)
                  : (s.calculatedValues as any);
              if (Number(calc?.vendorPrice) > 0) vCost = Math.round(Number(calc.vendorPrice));
            } catch {
              // ignore
            }
          }
          if (vCost === 0 && !s.manualRate && Number(s.price) > 0 && Number(s.price) < totalCost) {
            vCost = Math.round(Number(s.price) - (Number(s.fixedCharge) || 0));
          }
          if (vCost > 0 && Math.abs(correctedAmt - totalCost) < 0.01 && Math.abs(vCost - totalCost) > 0.01) {
            correctedAmt = vCost;
          }
        }

        await prisma.invoice.update({
          where: { id: vInv.id },
          data: {
            customerId: null,
            ...(resolvedVendorId ? { vendorId: resolvedVendorId } : {}),
            totalAmount: correctedAmt,
          },
        });

        if (resolvedVendorId && correctedAmt > 0) {
          const existingVTx = await prisma.vendorTransaction.findFirst({
            where: orgWhere(session, {
              vendorId: resolvedVendorId,
              type: "DEBIT",
              OR: [{ reference: vInv.invoiceNumber }, { invoice: vInv.invoiceNumber }],
            }),
          });
          if (!existingVTx) {
            const desc = buildShipmentDebitTransactionLineDescription(
              vInv.shipment?.trackingId || vInv.trackingNumber || "N/A",
              vInv.shipment?.destination || vInv.destination || "N/A",
              vInv.shipment?.packaging || "Wpx",
              Number(vInv.shipment?.totalWeight || vInv.shipment?.weight || vInv.weight) || 0
            );
            await addVendorTransaction(
              prisma,
              resolvedVendorId,
              "DEBIT",
              correctedAmt,
              desc,
              vInv.invoiceNumber,
              vInv.invoiceNumber,
              vInv.shipment?.shipmentDate || vInv.invoiceDate || vInv.createdAt,
              session.organizationId
            );
          }
        }

        const tracking = vInv.shipment?.trackingId || vInv.trackingNumber || vInv.invoiceNumber;
        await updateVendorJournalEntry(
          prisma,
          resolvedVendorId ?? 0,
          Number(vInv.totalAmount) || 0,
          correctedAmt,
          vInv.invoiceNumber,
          `Vendor invoice for shipment ${tracking}`,
          session.organizationId,
          vInv.shipment?.shipmentDate || vInv.invoiceDate || undefined
        );
      }

      if (vendorInvNumbers.length > 0) {
        await prisma.customerTransaction.deleteMany({
          where: orgWhere(session, { customerId, type: "DEBIT", reference: { in: vendorInvNumbers } }),
        });
      }
    }

    // 2. Deduplicate DEBITs + clean orphan rows
    const remainingDebits = await prisma.customerTransaction.findMany({
      where: orgWhere(session, { customerId, type: "DEBIT" }),
      orderBy: { id: "asc" },
      select: { id: true, invoice: true, reference: true, description: true },
    });
    const { duplicateIds } = dedupeDebitTransactions("customer", remainingDebits);
    if (duplicateIds.length > 0) {
      await prisma.customerTransaction.deleteMany({ where: { id: { in: duplicateIds } } });
    }
    const orphanIds = await cleanOrphanPartyTransactions("customer", session, customerId);
    if (duplicateIds.length > 0 || orphanIds.length > 0) {
      partyObj.currentBalance = await recomputeAndPersistSimpleBalance("customer", session, customerId);
    }
  } catch (err) {
    console.error("Error in customer transaction self-heal:", err);
  }

  // 3. Sync customer invoice DEBIT amounts & backfill missing DEBIT rows
  const invoices = await prisma.invoice.findMany({
    where: orgWhere(session, { customerId, profile: "Customer", status: { not: "Cancelled" } }),
    include: {
      shipment: {
        select: {
          trackingId: true,
          destination: true,
          packaging: true,
          weight: true,
          totalWeight: true,
          shipmentDate: true,
          recipientName: true,
          totalCost: true,
          price: true,
        },
      },
    },
  });

  if (invoices.length > 0) {
    const invNums = invoices.map((i) => i.invoiceNumber);
    const existingDebits = await prisma.customerTransaction.findMany({
      where: orgWhere(session, {
        customerId,
        type: "DEBIT",
        OR: [{ reference: { in: invNums } }, { invoice: { in: invNums } }],
      }),
      select: { id: true, reference: true, invoice: true, amount: true, description: true },
    });
    const debitMap = new Map<string, { id: number; amount: number }>();
    const existingSet = new Set<string>();
    for (const t of existingDebits) {
      if (isCustomerCreditNoteReference(t.reference) || isCustomerCreditNoteReference(t.invoice) || isAdjText(t.description)) {
        continue;
      }
      const key = t.invoice || t.reference;
      if (key && !isStartingBalanceRef(key)) {
        debitMap.set(key, { id: t.id, amount: Number(t.amount || 0) });
        existingSet.add(key);
      }
      if (t.reference) existingSet.add(t.reference);
      if (t.invoice) existingSet.add(t.invoice);
    }

    let modified = false;
    for (const inv of invoices) {
      let invTotal = Number(inv.totalAmount) || 0;
      if (invTotal <= 0 && inv.shipment) {
        const shipCost = Number((inv.shipment as any).totalCost || (inv.shipment as any).price || 0);
        if (shipCost > 0) {
          await prisma.invoice.update({ where: { id: inv.id }, data: { totalAmount: shipCost } });
          inv.totalAmount = shipCost;
          invTotal = shipCost;
        }
      }
      const existing = invTotal > 0 ? debitMap.get(inv.invoiceNumber) : undefined;
      if (existing && Math.abs(existing.amount - invTotal) > 0.01) {
        await prisma.customerTransaction.update({ where: { id: existing.id }, data: { amount: invTotal } });
        modified = true;
      }
    }

    for (const inv of invoices) {
      if (existingSet.has(inv.invoiceNumber) || Number(inv.totalAmount) <= 0) continue;
      modified = true;
      const prefix = inv.shipment?.recipientName ? `Consignee: ${inv.shipment.recipientName} | ` : "";
      const desc =
        prefix +
        buildShipmentDebitTransactionLineDescription(
          inv.shipment?.trackingId || inv.trackingNumber || "N/A",
          inv.shipment?.destination || inv.destination || "N/A",
          inv.shipment?.packaging || "Wpx",
          Number(inv.shipment?.totalWeight || inv.shipment?.weight || 0)
        );
      await prisma.customerTransaction.create({
        data: {
          organizationId: session.organizationId,
          customerId,
          type: "DEBIT",
          amount: Number(inv.totalAmount),
          description: desc,
          reference: inv.invoiceNumber,
          invoice: inv.invoiceNumber,
          previousBalance: 0,
          newBalance: -Number(inv.totalAmount),
          createdAt: inv.shipment?.shipmentDate || inv.invoiceDate || inv.createdAt,
        },
      });
    }

    if (modified) {
      partyObj.currentBalance = await recomputeAndPersistSimpleBalance("customer", session, customerId);
    }
  }

  try {
    await healPartyNoteTransactions("customer", session, customerId);
  } catch (err) {
    console.error("Error healing customer credit/debit notes:", err);
  }
}

async function healVendorLedger(
  session: SessionPayload,
  vendorId: number,
  partyObj: { CompanyName: string | null; currentBalance: number }
) {
  try {
    // 1. Link unlinked Vendor invoices matching CompanyName
    if (partyObj.CompanyName) {
      const unlinked = await prisma.invoice.findMany({
        where: orgWhere(session, {
          vendorId: null,
          profile: "Vendor",
          status: { not: "Cancelled" },
          shipment: { vendor: { equals: partyObj.CompanyName.trim() } },
        }),
        select: { id: true },
      });
      if (unlinked.length > 0) {
        await prisma.invoice.updateMany({
          where: { id: { in: unlinked.map((i) => i.id) } },
          data: { vendorId, customerId: null },
        });
      }
    }

    // 2. Deduplicate DEBITs, remove orphans & bogus prepayment rows, recover zeroed amounts
    const vendorInvoices = await prisma.invoice.findMany({
      where: orgWhere(session, { vendorId, profile: "Vendor", status: { not: "Cancelled" } }),
      include: {
        shipment: {
          select: {
            trackingId: true,
            destination: true,
            packaging: true,
            weight: true,
            totalWeight: true,
            shipmentDate: true,
          },
        },
      },
    });

    if (vendorInvoices.length > 0) {
      const invNums = vendorInvoices.map((i) => i.invoiceNumber);
      const existingDebits = await prisma.vendorTransaction.findMany({
        where: orgWhere(session, {
          vendorId,
          type: "DEBIT",
          OR: [{ reference: { in: invNums } }, { invoice: { in: invNums } }],
        }),
        orderBy: { id: "asc" },
        select: { id: true, reference: true, invoice: true, amount: true, description: true },
      });

      const { duplicateIds, seenInv } = dedupeDebitTransactions("vendor", existingDebits);
      if (duplicateIds.length > 0) {
        await prisma.vendorTransaction.deleteMany({ where: { id: { in: duplicateIds } } });
      }

      const orphanIds = await cleanOrphanPartyTransactions("vendor", session, vendorId);
      if (duplicateIds.length > 0 || orphanIds.length > 0) {
        partyObj.currentBalance = await recomputeAndPersistSimpleBalance("vendor", session, vendorId);
      }

      const bogusCredits = await prisma.vendorTransaction.findMany({
        where: orgWhere(session, {
          vendorId,
          type: "CREDIT",
          OR: [
            { reference: { startsWith: "CREDIT-" } },
            { description: { startsWith: "Balance applied for vendor invoice" } },
          ],
        }),
        select: { id: true, reference: true, invoice: true, amount: true },
      });
      const creditAppliedByInv = new Map<string, number>();
      for (const bc of bogusCredits) {
        const k = bc.invoice || bc.reference?.replace(/^CREDIT-/, "") || "";
        const amt = Number(bc.amount) || 0;
        if (k && amt > 0) creditAppliedByInv.set(k, Math.max(creditAppliedByInv.get(k) || 0, amt));
      }
      if (bogusCredits.length > 0) {
        await prisma.vendorTransaction.deleteMany({ where: { id: { in: bogusCredits.map((b) => b.id) } } });
        const refs = bogusCredits.map((b) => b.reference).filter((r): r is string => Boolean(r?.startsWith("CREDIT-")));
        if (refs.length > 0) {
          await prisma.journalEntry.deleteMany({ where: orgWhere(session, { reference: { in: refs } }) });
        }
      }

      const vendorPayments = await prisma.payment.findMany({
        where: orgWhere(session, { toVendorId: vendorId }),
        select: { description: true, allocations: { select: { invoiceId: true, amount: true } } },
      });
      const allocByInvId = new Map<number, number>();
      const allocByInvNum = new Map<string, number>();
      for (const vp of vendorPayments) {
        for (const al of (vp as any).allocations || []) {
          const amt = Number(al.amount) || 0;
          if (amt > 0) allocByInvId.set(al.invoiceId, (allocByInvId.get(al.invoiceId) || 0) + amt);
        }
        if (vp.description?.includes("ALLOCATIONS:")) {
          const part = vp.description.split("ALLOCATIONS:")[1]?.split(/\s/)[0] || "";
          for (const pair of part.split("|")) {
            const [invNum, amtStr] = pair.split(":");
            const amt = parseFloat(amtStr || "0");
            if (invNum && amt > 0) {
              allocByInvNum.set(invNum.trim(), Math.max(allocByInvNum.get(invNum.trim()) || 0, Math.round(amt)));
            }
          }
        }
      }

      const shipIds = vendorInvoices.map((i) => i.shipmentId).filter((s): s is number => typeof s === "number");
      const fullShips = shipIds.length
        ? await prisma.shipment.findMany({
            where: { id: { in: shipIds } },
            select: {
              id: true,
              vendor: true,
              serviceMode: true,
              destination: true,
              packaging: true,
              weight: true,
              totalWeight: true,
              price: true,
              fixedCharge: true,
              cos: true,
              calculatedValues: true,
            },
          })
        : [];
      const fullShipMap = new Map(fullShips.map((s) => [s.id, s]));

      const dupSet = new Set(duplicateIds);
      const keptDebitByInv = new Map<string, { id: number; amount: number }>();
      for (const t of existingDebits) {
        if (dupSet.has(t.id) || isVendorDebitNoteReference(t.reference) || isVendorDebitNoteReference(t.invoice) || isAdjText(t.description)) {
          continue;
        }
        const k = t.invoice || t.reference;
        if (k && !keptDebitByInv.has(k)) keptDebitByInv.set(k, { id: t.id, amount: Number(t.amount) || 0 });
      }

      for (const inv of vendorInvoices) {
        const fs = inv.shipmentId ? fullShipMap.get(inv.shipmentId) : undefined;
        let trueAmt = Number(inv.totalAmount) || 0;
        if (trueAmt <= 0 && fs && Number(fs.cos) > 0) trueAmt = Math.round(Number(fs.cos));
        if (trueAmt <= 0 && fs?.calculatedValues) {
          try {
            const calc =
              typeof fs.calculatedValues === "string" ? JSON.parse(fs.calculatedValues) : (fs.calculatedValues as any);
            const vp = Number(calc?.vendorPrice) || Number(calc?.cos) || 0;
            if (vp > 0) trueAmt = Math.round(vp);
          } catch {
            // ignore
          }
        }
        if (trueAmt <= 0) {
          trueAmt = Math.max(
            allocByInvNum.get(inv.invoiceNumber) || 0,
            allocByInvId.get(inv.id) || 0,
            creditAppliedByInv.get(inv.invoiceNumber) || 0
          );
        }
        if (trueAmt <= 0 && Array.isArray(inv.lineItems)) {
          const sum = (inv.lineItems as any[]).reduce(
            (s, li) => (li?.description !== "Balance Applied" && Number(li?.value) > 0 ? s + Number(li.value) : s),
            0
          );
          if (sum > 0) trueAmt = Math.round(sum);
        }
        if (trueAmt <= 0 && fs) {
          const match = await lookupVendorRate(prisma, {
            organizationId: session.organizationId,
            vendor: fs.vendor || partyObj.CompanyName,
            serviceMode: fs.serviceMode,
            destination: fs.destination || inv.destination,
            packaging: fs.packaging,
            weight: Number(fs.totalWeight || fs.weight || inv.weight) || 0,
          });
          if (match && match.vendorPrice > 0) trueAmt = Math.round(match.vendorPrice);
        }
        if (trueAmt <= 0 && fs && Number(fs.price) > 0) {
          const fallback = Math.round(Number(fs.price) - (Number(fs.fixedCharge) || 0));
          if (fallback > 0) trueAmt = fallback;
        }

        if (trueAmt > 0) {
          if ((Number(inv.totalAmount) || 0) <= 0) {
            await prisma.invoice.update({ where: { id: inv.id }, data: { totalAmount: trueAmt } });
            (inv as any).totalAmount = trueAmt;
          }
          if (fs && (Number(fs.cos) || 0) <= 0) {
            await prisma.shipment.update({ where: { id: fs.id }, data: { cos: trueAmt } });
          }
          const kept = keptDebitByInv.get(inv.invoiceNumber);
          if (kept && Math.abs(kept.amount - trueAmt) > 0.01) {
            await prisma.vendorTransaction.update({ where: { id: kept.id }, data: { amount: trueAmt } });
          }
        }
      }

      for (const inv of vendorInvoices) {
        if (seenInv.has(inv.invoiceNumber) || Number(inv.totalAmount) <= 0) continue;
        const desc = buildShipmentDebitTransactionLineDescription(
          inv.shipment?.trackingId || inv.trackingNumber || "N/A",
          inv.shipment?.destination || inv.destination || "N/A",
          inv.shipment?.packaging || "Wpx",
          Number(inv.shipment?.totalWeight || inv.shipment?.weight || inv.weight) || 0
        );
        await prisma.vendorTransaction.create({
          data: {
            organizationId: session.organizationId,
            vendorId,
            type: "DEBIT",
            amount: Number(inv.totalAmount),
            description: desc,
            reference: inv.invoiceNumber,
            invoice: inv.invoiceNumber,
            previousBalance: 0,
            newBalance: Number(inv.totalAmount),
            createdAt: inv.shipment?.shipmentDate || inv.invoiceDate || inv.createdAt,
          },
        });
      }
    }

    // 3. Heal vendor DebitNote transactions
    await healPartyNoteTransactions("vendor", session, vendorId);

    // 4. 5-pass restoration of missing vendor CREDIT rows backed by EXPENSE payments
    const payments = await prisma.payment.findMany({
      where: orgWhere(session, { toVendorId: vendorId, transactionType: "EXPENSE" }),
      orderBy: { id: "asc" },
      select: { id: true, date: true, amount: true, reference: true, invoice: true, description: true, category: true, createdAt: true },
    });
    const candidates = payments.filter((p) => {
      const ref = (p.reference || "").trim();
      return (
        (Number(p.amount) || 0) > 0 &&
        ref.length > 0 &&
        !isStartingBalanceRef(ref) &&
        !ref.startsWith("CREDIT-") &&
        !isVendorDebitNoteReference(ref) &&
        !isVendorDebitNoteReference(p.invoice) &&
        !/debit note|credit note|adjustment/i.test(p.category || "") &&
        !isAdjText(p.description)
      );
    });

    if (candidates.length > 0) {
      const existingCredits = await prisma.vendorTransaction.findMany({
        where: orgWhere(session, { vendorId, type: "CREDIT" }),
        orderBy: { id: "asc" },
        select: { id: true, amount: true, reference: true, invoice: true, createdAt: true },
      });
      const usedCreditIds = new Set<number>();
      const matchedPayIds = new Set<number>();
      const normRef = (r?: string | null) => (r || "").trim().toLowerCase();
      const baseRef = (r: string) => r.replace(/-\d+$/, "");
      const nearDate = (a: Date, b: Date) => Math.abs(a.getTime() - b.getTime()) <= DAY_MS;

      const matchPasses: Array<(p: (typeof candidates)[number], c: (typeof existingCredits)[number]) => boolean> = [
        (p, c) => {
          const cRef = normRef(c.reference);
          if (cRef === `payment-${p.id}` || cRef === `pay-${p.id}`) return true;
          return (
            cRef === normRef(p.reference) &&
            (c.invoice || "").trim() === (p.invoice || "").trim() &&
            Math.abs((Number(c.amount) || 0) - (Number(p.amount) || 0)) <= 0.01
          );
        },
        (p, c) =>
          normRef(c.reference) === normRef(p.reference) &&
          Math.abs((Number(c.amount) || 0) - (Number(p.amount) || 0)) <= 0.01,
        (p, c) => normRef(c.reference) === normRef(p.reference),
        (p, c) => {
          const cRef = normRef(c.reference);
          return (
            Boolean(cRef) &&
            baseRef(cRef) === baseRef(normRef(p.reference)) &&
            Math.abs((Number(c.amount) || 0) - (Number(p.amount) || 0)) <= 0.01 &&
            nearDate(c.createdAt, p.date || p.createdAt)
          );
        },
        (p, c) =>
          Boolean((p.invoice || "").trim()) &&
          (c.invoice || "").trim() === (p.invoice || "").trim() &&
          Math.abs((Number(c.amount) || 0) - (Number(p.amount) || 0)) <= 0.01 &&
          nearDate(c.createdAt, p.date || p.createdAt),
      ];

      for (const pred of matchPasses) {
        for (const p of candidates) {
          if (matchedPayIds.has(p.id)) continue;
          const hit = existingCredits.find((c) => !usedCreditIds.has(c.id) && pred(p, c));
          if (hit) {
            usedCreditIds.add(hit.id);
            matchedPayIds.add(p.id);
          }
        }
      }

      for (const p of candidates) {
        if (matchedPayIds.has(p.id)) continue;
        const pAmt = Number(p.amount) || 0;
        const cleanDesc =
          (p.description || "").replace(/\s*\|\s*ALLOCATIONS:[^\s]*/i, "").trim() ||
          (p.invoice ? `Payment for invoice ${p.invoice}` : "Vendor Payment");
        await prisma.vendorTransaction.create({
          data: {
            organizationId: session.organizationId,
            vendorId,
            type: "CREDIT",
            amount: pAmt,
            description: cleanDesc,
            reference: p.reference!.trim(),
            invoice: p.invoice || null,
            previousBalance: 0,
            newBalance: -pAmt,
            createdAt: p.date || p.createdAt,
          },
        });
      }
    }
  } catch (err) {
    console.error("Error in vendor transaction self-heal:", err);
  }
}

async function loadPartyVoucherContext(
  party: PartyKind,
  session: SessionPayload,
  partyId: number,
  txns: Array<{ type: string; invoice: string | null; reference: string | null }>
) {
  const isCust = party === "customer";
  const noteRefs = Array.from(
    new Set(txns.filter((t) => isPartyNoteRef(party, t.reference)).map((t) => t.reference!))
  );
  const invNums = Array.from(new Set(txns.map((t) => t.invoice).filter((v): v is string => Boolean(v))));
  const creditTxns = txns.filter((t) => t.type === "CREDIT");
  const creditRefs = Array.from(new Set(creditTxns.map((t) => t.reference).filter((v): v is string => Boolean(v))));
  const creditInvs = Array.from(new Set(creditTxns.map((t) => t.invoice).filter((v): v is string => Boolean(v))));

  const payOr: any[] = [];
  if (creditRefs.length > 0) payOr.push({ reference: { in: creditRefs } });
  if (creditInvs.length > 0) payOr.push({ invoice: { in: creditInvs } });

  const [notes, invoices, payments] = await Promise.all([
    noteRefs.length > 0
      ? isCust
        ? prisma.creditNote.findMany({
            where: { ...creditNoteOrgFilter(session), creditNoteNumber: { in: noteRefs } },
            select: { creditNoteNumber: true, date: true, invoice: { select: { invoiceNumber: true } } },
          })
        : prisma.debitNote.findMany({
            where: { ...debitNoteOrgFilter(session), debitNoteNumber: { in: noteRefs } },
            select: { debitNoteNumber: true, date: true, bill: { select: { invoiceNumber: true } } },
          })
      : Promise.resolve([]),
    invNums.length > 0
      ? prisma.invoice.findMany({
          where: orgWhere(session, {
            ...(isCust ? { customerId: partyId } : {}),
            invoiceNumber: { in: invNums },
          }),
          select: {
            invoiceNumber: true,
            invoiceDate: true,
            shipment: { select: { shipmentDate: true } },
          },
        })
      : Promise.resolve([]),
    payOr.length > 0
      ? prisma.payment.findMany({
          where: orgWhere(session, {
            ...(isCust
              ? { fromCustomerId: partyId, transactionType: "INCOME" }
              : { toVendorId: partyId, transactionType: "EXPENSE" }),
            OR: payOr,
          }),
          select: { id: true, invoice: true, reference: true, date: true, amount: true },
          orderBy: { date: "desc" },
        })
      : Promise.resolve([]),
  ]);

  const notesDateMap = new Map<string, Date>();
  const noteInvoiceMap = new Map<string, string>();
  for (const n of notes as any[]) {
    const key = isCust ? n.creditNoteNumber : n.debitNoteNumber;
    if (n.date) notesDateMap.set(key, n.date);
    const inv = isCust ? n.invoice?.invoiceNumber : n.bill?.invoiceNumber;
    if (inv) noteInvoiceMap.set(key, inv);
  }

  const invoicesMap = new Map<string, InvoiceFieldsForDebitVoucher>();
  for (const inv of invoices) {
    invoicesMap.set(inv.invoiceNumber, {
      shipmentDate: inv.shipment?.shipmentDate ?? undefined,
      invoiceDate: inv.invoiceDate,
    });
  }

  return { notesDateMap, noteInvoiceMap, invoicesMap, paymentsForVoucher: payments };
}

async function computeCustomerMetrics(
  session: SessionPayload,
  filteredTxns: Array<{ invoice: string | null; type: string; reference: string | null }>
) {
  const empty = { totalShipments: 0, totalSpent: 0, avgOrderValue: 0, grossProfit: 0 };
  try {
    const invNums = Array.from(
      new Set(
        filteredTxns
          .filter((t) => t.invoice && t.type === "DEBIT" && t.reference && t.reference === t.invoice)
          .map((t) => t.invoice!)
      )
    );
    if (invNums.length === 0) return empty;

    const baseInvs = await prisma.invoice.findMany({
      where: orgWhere(session, {
        invoiceNumber: { in: invNums },
        profile: "Customer",
        status: { not: "Cancelled" },
      }),
      select: { invoiceNumber: true, totalAmount: true, shipmentId: true },
    });
    const vendorInvNos = Array.from(new Set(baseInvs.map((i) => generateVendorInvoiceNumber(i.invoiceNumber))));
    const shipIds = baseInvs.map((i) => i.shipmentId).filter((s): s is number => s != null);

    const vendorInvs = await prisma.invoice.findMany({
      where: orgWhere(session, {
        profile: "Vendor",
        status: { not: "Cancelled" },
        OR: [
          { invoiceNumber: { in: vendorInvNos } },
          ...(shipIds.length > 0 ? [{ shipmentId: { in: shipIds } }] : []),
        ],
      }),
      select: { invoiceNumber: true, totalAmount: true, shipmentId: true },
    });
    const vAmtByInv = new Map(vendorInvs.map((i) => [i.invoiceNumber, Number(i.totalAmount) || 0]));
    const vAmtByShip = new Map<number, number>();
    for (const i of vendorInvs) {
      if (i.shipmentId != null) vAmtByShip.set(i.shipmentId, Number(i.totalAmount) || 0);
    }

    const totalShipments = baseInvs.length;
    let totalSpent = 0;
    let grossProfit = 0;
    for (const inv of baseInvs) {
      const amt = Number(inv.totalAmount || 0);
      const vAmt =
        (inv.shipmentId != null ? vAmtByShip.get(inv.shipmentId) : undefined) ??
        vAmtByInv.get(generateVendorInvoiceNumber(inv.invoiceNumber)) ??
        0;
      totalSpent += amt;
      grossProfit += amt - vAmt;
    }

    return {
      totalShipments,
      totalSpent,
      avgOrderValue: totalShipments > 0 ? totalSpent / totalShipments : 0,
      grossProfit,
    };
  } catch (e) {
    console.error("Failed to compute customer metrics:", e);
    return empty;
  }
}

// ─── Unified GET & POST Route Services ───────────────────────────────────────

const ALLOWED_SORT_FIELDS = ["createdAt", "amount", "type", "description", "reference"] as const;

export async function getPartyTransactions(
  party: PartyKind,
  session: SessionPayload,
  partyId: number,
  searchParams: URLSearchParams
) {
  const isCust = party === "customer";
  const partyModel = (isCust ? prisma.customers : prisma.vendors) as any;
  const txModel = (isCust ? prisma.customerTransaction : prisma.vendorTransaction) as any;
  const idField = isCust ? "customerId" : "vendorId";

  const partyRow = await partyModel.findFirst({
    where: orgWhere(session, { id: partyId }),
    select: {
      id: true,
      CompanyName: true,
      PersonName: true,
      currentBalance: true,
      creditLimit: true,
      Address: true,
      City: true,
      Country: true,
    },
  });
  if (!partyRow) throw new HttpError(404, isCust ? "Customer not found" : "Vendor not found");

  const { page, take: limit, skip } = parseListPaging(searchParams, 10);
  const search = searchParams.get("search") || "";
  const fromDate = searchParams.get("fromDate");
  const toDate = searchParams.get("toDate");
  const rawSortField = searchParams.get("sortField") || "createdAt";
  const validSortField = (ALLOWED_SORT_FIELDS as readonly string[]).includes(rawSortField)
    ? rawSortField
    : "createdAt";
  const validSortOrder: "asc" | "desc" = searchParams.get("sortOrder") === "asc" ? "asc" : "desc";
  const recalcBalances = searchParams.get("recalc") === "true";

  // GET is strictly read-only — never mutate invoices, shipments, or ledger rows on page load.
  // Explicit recalculation persists balances only when recalc=true is requested by the user.
  void healCustomerLedger;
  void healVendorLedger;

  // Load minimal fields for full party history once so running balances are chronologically exact,
  // and run search lookup in parallel when requested (no dependency on allTxns).
  const [allTxns, searchMatchedRows] = await Promise.all([
    txModel.findMany({
      where: orgWhere(session, { [idField]: partyId }),
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        type: true,
        amount: true,
        createdAt: true,
        invoice: true,
        reference: true,
        ...(validSortField === "description" ? { description: true } : {}),
      },
    }) as Promise<any[]>,
    search
      ? buildPartySearchWhere(party, session, partyId, search).then(
          (searchWhere) =>
            txModel.findMany({
              where: searchWhere,
              select: { id: true },
            }) as Promise<Array<{ id: number }>>
        )
      : Promise.resolve(null),
  ]);

  const buildPartyDto = (bal: number) => ({
    id: partyRow.id,
    CompanyName: partyRow.CompanyName,
    PersonName: partyRow.PersonName,
    currentBalance: Number(bal || 0),
    creditLimit: Number(partyRow.creditLimit || 0),
    Address: partyRow.Address,
    City: partyRow.City,
    Country: partyRow.Country,
  });

  if (allTxns.length === 0) {
    return ok({
      [party]: buildPartyDto(partyRow.currentBalance),
      ...(isCust ? { metrics: { grossProfit: 0, totalShipments: 0, avgOrderValue: 0, totalSpent: 0 } } : {}),
      transactions: [],
      total: 0,
      page,
      limit: limit || 0,
      totalPages: 1,
    });
  }

  const voucherCtx = await loadPartyVoucherContext(party, session, partyId, allTxns);
  const withVoucher = allTxns.map((t) => ({
    ...t,
    voucherDate: computePartyVoucherDate(t, voucherCtx),
    resolvedNoteInvoice:
      t.invoice ?? (t.reference ? voucherCtx.noteInvoiceMap.get(t.reference) ?? null : null),
  }));

  const chronological = [...withVoucher].sort((a, b) =>
    compareVoucherChronological(party, a, b, true)
  );
  const { balanceByTxId, finalBalance, updates } = computeRunningBalances(party, chronological);

  if (recalcBalances) {
    const CHUNK = 20;
    for (let i = 0; i < updates.length; i += CHUNK) {
      await Promise.all(
        updates.slice(i, i + CHUNK).map(({ id, previousBalance, newBalance }) =>
          txModel.update({ where: { id }, data: { previousBalance, newBalance } })
        )
      );
    }
    await partyModel.update({ where: { id: partyId }, data: { currentBalance: finalBalance } });
    partyRow.currentBalance = finalBalance;
  }

  // Filter by voucherDate range
  let filtered = withVoucher;
  if (fromDate || toDate) {
    const fromObj = fromDate ? new Date(fromDate) : null;
    const toObj = toDate ? new Date(toDate) : null;
    filtered = filtered.filter((t) => {
      if (fromObj && t.voucherDate < fromObj) return false;
      if (toObj && t.voucherDate > toObj) return false;
      return true;
    });
  }

  // Filter by pre-fetched search criteria
  if (searchMatchedRows !== null) {
    const matchedIds = new Set(searchMatchedRows.map((m) => m.id));
    filtered = filtered.filter((t) => matchedIds.has(t.id));
  }

  if (filtered.length === 0) {
    return ok({
      [party]: buildPartyDto(partyRow.currentBalance),
      ...(isCust ? { metrics: { grossProfit: 0, totalShipments: 0, avgOrderValue: 0, totalSpent: 0 } } : {}),
      transactions: [],
      total: 0,
      page,
      limit: limit || 0,
      totalPages: 1,
    });
  }

  const total = filtered.length;

  // Sort filtered transactions
  filtered.sort((a, b) => {
    if (validSortField === "createdAt") return compareDisplayOrder(a, b, validSortOrder, party);
    const av = a[validSortField];
    const bv = b[validSortField];
    const cmp =
      typeof av === "number" || typeof bv === "number"
        ? (Number(av) || 0) - (Number(bv) || 0)
        : String(av ?? "").localeCompare(String(bv ?? ""));
    return validSortOrder === "desc" ? -cmp : cmp;
  });

  const pageSlice = limit ? filtered.slice(skip, skip + limit) : filtered;
  const pageIds = pageSlice.map((t) => t.id);

  // Enrich ONLY the paginated page in parallel with customer metrics
  const pageInvNums = Array.from(
    new Set(
      pageSlice
        .flatMap((t) => [t.invoice, t.resolvedNoteInvoice])
        .filter((v): v is string => Boolean(v))
    )
  );
  const [metrics, fullInvoices, pageFullTxns] = await Promise.all([
    isCust ? computeCustomerMetrics(session, filtered) : Promise.resolve(undefined),
    pageInvNums.length
      ? prisma.invoice.findMany({
          where: orgWhere(session, { invoiceNumber: { in: pageInvNums } }),
          select: {
            invoiceNumber: true,
            shipment: {
              select: {
                trackingId: true,
                weight: true,
                destination: true,
                referenceNumber: true,
                deliveryStatus: true,
                shipmentDate: true,
                recipientName: true,
              },
            },
          },
        })
      : Promise.resolve([]),
    pageIds.length
      ? (txModel.findMany({
          where: orgWhere(session, { id: { in: pageIds } }),
        }) as Promise<any[]>)
      : Promise.resolve([]),
  ]);
  const fullInvMap = new Map(fullInvoices.map((i) => [i.invoiceNumber, i]));
  const fullTxById = new Map(pageFullTxns.map((row) => [row.id, row]));

  const enriched = pageSlice.map((t) => {
    const noteDate = t.reference ? voucherCtx.notesDateMap.get(t.reference) : undefined;
    const fromNote = Boolean(noteDate);

    let paymentDate: string | undefined;
    if (t.type === "CREDIT" && !fromNote) {
      const pd = resolveCreditPaymentVoucherDate(
        { amount: t.amount, invoice: t.invoice, reference: t.reference, createdAt: t.createdAt },
        voucherCtx.paymentsForVoucher
      );
      if (pd) paymentDate = pd.toISOString();
    }

    const invKey = isCust
      ? t.resolvedNoteInvoice
      : (t.invoice && fullInvMap.has(t.invoice) ? t.invoice : null) ??
        (t.reference ? voucherCtx.noteInvoiceMap.get(t.reference) ?? null : null);
    const invRow = invKey ? fullInvMap.get(invKey) : undefined;
    const ship = invRow?.shipment;

    const shipmentInfo = ship
      ? {
          awbNo: ship.trackingId,
          weight: ship.weight,
          destination: ship.destination,
          referenceNo: ship.referenceNumber,
          status: ship.deliveryStatus || "Sale",
          shipmentDate: ship.shipmentDate,
        }
      : null;

    const bal = balanceByTxId.get(t.id);
    const { voucherDate, resolvedNoteInvoice, ...fallbackTx } = t;
    void resolvedNoteInvoice;
    const rawTx = fullTxById.get(t.id) ?? fallbackTx;

    return {
      ...rawTx,
      previousBalance: bal ? bal.previousBalance : rawTx.previousBalance,
      newBalance: bal ? bal.newBalance : rawTx.newBalance,
      ...(isCust ? { invoice: invKey } : {}),
      shipmentInfo,
      shipmentDate: ship?.shipmentDate ? ship.shipmentDate.toISOString() : undefined,
      paymentDate,
      ...(isCust
        ? { creditNoteDate: noteDate ? noteDate.toISOString() : undefined }
        : {
            debitNoteDate: noteDate ? noteDate.toISOString() : undefined,
            ledgerVoucherDate: voucherDate.toISOString(),
          }),
      consigneeName: ship?.recipientName || undefined,
      trackingId: ship?.trackingId || undefined,
    };
  });

  return ok({
    [party]: buildPartyDto(finalBalance),
    ...(isCust ? { metrics } : {}),
    transactions: enriched,
    total,
    page,
    limit: limit || total,
    totalPages: limit ? Math.ceil(total / limit) : 1,
  });
}

export async function postPartyTransaction(
  party: PartyKind,
  session: SessionPayload,
  partyId: number,
  body: Record<string, any>
) {
  const isCust = party === "customer";
  const partyModel = (isCust ? prisma.customers : prisma.vendors) as any;
  const txModel = (isCust ? prisma.customerTransaction : prisma.vendorTransaction) as any;
  const idField = isCust ? "customerId" : "vendorId";

  const exists = await partyModel.findFirst({ where: orgWhere(session, { id: partyId }) });
  if (!exists) throw new HttpError(404, isCust ? "Customer not found" : "Vendor not found");

  const { type, amount, description, reference, date } = body;
  if (!type || !amount || !description) {
    throw new HttpError(400, "Type, amount, and description are required");
  }
  if (type !== "CREDIT" && type !== "DEBIT") {
    throw new HttpError(400, "Type must be CREDIT or DEBIT");
  }

  const parsedAmt = parseFloat(String(amount));
  const isStarting = isStartingBalanceRef(reference);
  const startPrefix = isCust ? "STARTING-BALANCE-CUST" : "STARTING-BALANCE-VEND";
  const debitJeType = isCust ? "CUSTOMER_DEBIT" : "VENDOR_DEBIT";
  const creditJeType = isCust ? "CUSTOMER_CREDIT" : "VENDOR_CREDIT";

  if (isStarting) {
    const existingStart = await txModel.findFirst({
      where: orgWhere(session, { [idField]: partyId, reference: { startsWith: "STARTING-BALANCE" } }),
    });

    if (existingStart) {
      const txDate = date ? parseDateInputAsLocalDate(date) : new Date("1970-01-01");
      const targetRef = existingStart.reference || `${startPrefix}-${partyId}`;
      const existingJes = await prisma.journalEntry.findMany({
        where: orgWhere(session, { reference: targetRef }),
        select: { id: true },
      });
      if (existingJes.length > 0) {
        const ids = existingJes.map((e) => e.id);
        await prisma.journalEntryLine.deleteMany({ where: { journalEntryId: { in: ids } } });
        await prisma.journalEntry.deleteMany({ where: { id: { in: ids } } });
      }

      const startBal = signedLedgerDelta(party, type, parsedAmt);
      await txModel.update({
        where: { id: existingStart.id },
        data: {
          type,
          amount: parsedAmt,
          description,
          reference,
          createdAt: txDate,
          previousBalance: 0,
          newBalance: startBal,
        },
      });

      if (type === "DEBIT") {
        await createJournalEntryForTransaction(
          prisma,
          debitJeType,
          parsedAmt,
          description,
          reference,
          undefined,
          txDate,
          session.organizationId
        );
      }

      return ok({
        success: true,
        message: "Starting balance updated successfully",
        previousBalance: 0,
        newBalance: startBal,
      });
    }
  }

  const parsedDate = date ? parseDateInputAsLocalDate(date) : undefined;
  if (!isStarting) {
    await assertPeriodOpen(session.organizationId, parsedDate ?? new Date(), `post ${party} transaction`);
  }
  const result = isCust
    ? await addCustomerTransaction(
        prisma,
        partyId,
        type,
        parsedAmt,
        description,
        reference,
        undefined,
        parsedDate,
        session.organizationId
      )
    : await addVendorTransaction(
        prisma,
        partyId,
        type,
        parsedAmt,
        description,
        reference,
        undefined,
        parsedDate,
        session.organizationId
      );

  if (isStarting) {
    const created = await txModel.findFirst({
      where: orgWhere(session, { [idField]: partyId, reference }),
      orderBy: { createdAt: "desc" },
    });
    if (created) {
      const txDate = parsedDate ?? new Date("1970-01-01");
      await txModel.update({
        where: { id: created.id },
        data: {
          createdAt: txDate,
          previousBalance: 0,
          newBalance: signedLedgerDelta(party, type, parsedAmt),
        },
      });
      if (type === "DEBIT") {
        await createJournalEntryForTransaction(
          prisma,
          debitJeType,
          parsedAmt,
          description,
          reference,
          undefined,
          txDate,
          session.organizationId
        );
      }
    }
  } else {
    await createJournalEntryForTransaction(
      prisma,
      type === "CREDIT" ? creditJeType : debitJeType,
      parsedAmt,
      description,
      reference,
      undefined,
      parsedDate,
      session.organizationId
    );
  }

  return ok({
    success: true,
    message: "Transaction added successfully",
    previousBalance: result.previousBalance,
    newBalance: result.newBalance,
  });
}
