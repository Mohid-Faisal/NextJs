import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ok, HttpError } from "@/lib/api/handler";
import type { SessionPayload } from "@/lib/core/auth";
import { parseListPaging } from "@/lib/core/format";
import {
  creditNoteOrgFilter,
  debitNoteOrgFilter,
  findOrgChartAccount,
  findOrgChartAccountByFilter,
  findOrgCreditNote,
  findOrgDebitNote,
  nextJournalEntryNumber,
  orgWhere,
} from "@/lib/core/tenant";
import {
  extractNoteDetailDescription,
  formatAdjustmentReference,
  inferAdjustmentType,
  normalizeNoteLineDescription,
  parseDateInputAsLocalDate,
} from "@/lib/noteFormats";
import { nextSequenceNumber } from "@/lib/sequences";
import { assertPeriodOpen } from "@/lib/accounts/accountingGuards";
import { addCustomerTransaction, addVendorTransaction } from "@/lib/server/ledger";

export type NoteDomain = "credit" | "debit";
export type AdjustmentType = "CREDIT" | "DEBIT";

/** Pure party balance delta for a credit/debit note ledger entry. */
export function computeNoteBalanceDelta(
  domain: NoteDomain,
  txType: AdjustmentType,
  amount: number
): number {
  const amt = Math.abs(Number(amount) || 0);
  return domain === "credit" ? (txType === "CREDIT" ? amt : -amt) : txType === "DEBIT" ? amt : -amt;
}

const DOMAIN_META = {
  credit: {
    label: "Credit note",
    partyLabel: "Customer",
    partyParam: "customerId",
    partyRelation: "customer" as const,
    docRelation: "invoice" as const,
    numberField: "creditNoteNumber" as const,
    listKey: "creditNotes" as const,
    docsListKey: "invoices" as const,
    invoiceProfile: "Customer" as const,
    defaultCurrency: "PKR",
    fallbackType: "CREDIT" as AdjustmentType,
  },
  debit: {
    label: "Debit note",
    partyLabel: "Vendor",
    partyParam: "vendorId",
    partyRelation: "vendor" as const,
    docRelation: "bill" as const,
    numberField: "debitNoteNumber" as const,
    listKey: "debitNotes" as const,
    docsListKey: "bills" as const,
    invoiceProfile: "Vendor" as const,
    defaultCurrency: "USD",
    fallbackType: "DEBIT" as AdjustmentType,
  },
} as const;

const PARTY_SELECT = { id: true, PersonName: true, CompanyName: true } as const;
const DOC_SELECT = { id: true, invoiceNumber: true, totalAmount: true } as const;
const noteInclude = (domain: NoteDomain) =>
  domain === "credit"
    ? { customer: { select: PARTY_SELECT }, invoice: { select: DOC_SELECT } }
    : { vendor: { select: PARTY_SELECT }, bill: { select: DOC_SELECT } };

async function assertOrgParty(domain: NoteDomain, session: SessionPayload, partyId: number) {
  const found =
    domain === "credit"
      ? await prisma.customers.findFirst({ where: orgWhere(session, { id: partyId }), select: { id: true } })
      : await prisma.vendors.findFirst({ where: orgWhere(session, { id: partyId }), select: { id: true } });
  if (!found) throw new HttpError(404, `${DOMAIN_META[domain].partyLabel} not found`);
}

function resolveNoteType(
  domain: NoteDomain,
  note: { type?: string | null; description?: string | null },
  noteNumber: string,
  txnType?: string | null,
  overrideType?: unknown
): AdjustmentType {
  if (overrideType === "DEBIT" || overrideType === "CREDIT") return overrideType;
  if (note.type === "DEBIT" || note.type === "CREDIT") return note.type;
  return inferAdjustmentType({
    noteType: note.type,
    reference: noteNumber,
    description: note.description,
    transactionType: txnType === "DEBIT" || txnType === "CREDIT" ? txnType : null,
    fallback: DOMAIN_META[domain].fallbackType,
  });
}

async function resolveDefaultAccountIds(domain: NoteDomain, session: SessionPayload) {
  const findAcc = async (category: string, contains: string) =>
    (await findOrgChartAccountByFilter(session, { category, accountName: { contains } })) ??
    (await findOrgChartAccountByFilter(session, { category }));

  const [cash, revenue, expense] = await Promise.all([
    findAcc("Asset", "Cash"),
    findAcc("Revenue", domain === "credit" ? "Logistic" : "Other Revenue"),
    findAcc("Expense", domain === "credit" ? "Other Expense" : "Vendor"),
  ]);
  if (!cash || !revenue || !expense) {
    throw new HttpError(
      400,
      domain === "credit"
        ? "Required accounts not found. Please ensure at least one Asset (Cash), one Revenue, and one Expense account exist."
        : "Required accounts not found. Please ensure at least one Expense, Asset (Cash), and Revenue account exist in your Chart of Accounts."
    );
  }
  return { cashId: cash.id, revenueId: revenue.id, expenseId: expense.id };
}

function buildPaymentCreateData(
  domain: NoteDomain,
  entryType: AdjustmentType,
  organizationId: number,
  partyId: number,
  amount: number,
  parsedDate: Date,
  noteNumber: string,
  lineDesc: string,
  docLabel?: string
): Prisma.PaymentUncheckedCreateInput {
  const base = {
    organizationId,
    date: parsedDate,
    amount: Math.abs(amount),
    mode: "CASH" as const,
    reference: noteNumber,
    invoice: docLabel,
    description: lineDesc,
  };
  if (domain === "credit") {
    return {
      ...base,
      transactionType: (entryType === "DEBIT" ? "INCOME" : "EXPENSE") as "INCOME" | "EXPENSE",
      category: entryType === "DEBIT" ? "Customer Adjustment" : "Customer Credit",
      fromPartyType: "CUSTOMER" as const,
      fromCustomer: "Customer",
      toPartyType: "US" as const,
      toVendor: "Company",
    };
  }
  if (entryType === "DEBIT") {
    return {
      ...base,
      transactionType: "EXPENSE" as const,
      category: "Vendor Payment",
      fromPartyType: "US" as const,
      fromCustomer: "Company",
      toPartyType: "VENDOR" as const,
      toVendorId: partyId,
      toVendor: "Vendor",
    };
  }
  return {
    ...base,
    transactionType: "INCOME" as const,
    category: "Vendor Credit",
    fromPartyType: "VENDOR" as const,
    fromCustomer: "Vendor",
    toPartyType: "US" as const,
    toVendor: "Company",
  };
}

export async function listNotes(
  domain: NoteDomain,
  session: SessionPayload,
  searchParams: URLSearchParams
) {
  const meta = DOMAIN_META[domain];
  const { page, take: pageSize, skip } = parseListPaging(searchParams, 10);
  const search = searchParams.get("search") || "";
  const partyIdRaw = searchParams.get(meta.partyParam) || "";
  const sortField = searchParams.get("sortField") || "createdAt";
  const sortOrder = searchParams.get("sortOrder") || "desc";

  const where: Record<string, any> =
    domain === "credit" ? { ...creditNoteOrgFilter(session) } : { ...debitNoteOrgFilter(session) };
  if (search) {
    where.OR = [
      { [meta.numberField]: { contains: search } },
      { description: { contains: search } },
      { [meta.partyRelation]: { PersonName: { contains: search } } },
      { [meta.partyRelation]: { CompanyName: { contains: search } } },
    ];
  }
  if (partyIdRaw) {
    const pid = parseInt(partyIdRaw, 10);
    await assertOrgParty(domain, session, pid);
    where[meta.partyParam] = pid;
  }

  const orderBy: Record<string, any> =
    sortField === meta.partyRelation
      ? { [meta.partyRelation]: { PersonName: sortOrder } }
      : sortField === meta.docRelation
        ? { [meta.docRelation]: { invoiceNumber: sortOrder } }
        : { [sortField]: sortOrder };

  const noteDelegate = (domain === "credit" ? prisma.creditNote : prisma.debitNote) as any;
  const txDelegate = (domain === "credit" ? prisma.customerTransaction : prisma.vendorTransaction) as any;

  const [notes, total, sumResult] = await Promise.all([
    noteDelegate.findMany({ where, include: noteInclude(domain), orderBy, skip, take: pageSize }),
    noteDelegate.count({ where }),
    noteDelegate.aggregate({ where, _sum: { amount: true } }),
  ]);

  const noteRefs = notes.map((n: any) => n[meta.numberField] as string).filter(Boolean);
  const linkedTxns: Array<{ reference: string | null; type: string }> = noteRefs.length
    ? await txDelegate.findMany({
        where: orgWhere(session, { reference: { in: noteRefs } }),
        select: { reference: true, type: true },
      })
    : [];
  const txnTypeByRef = new Map(linkedTxns.map((t) => [t.reference!, t.type]));

  return ok({
    [meta.listKey]: notes.map((n: any) => ({
      ...n,
      type: resolveNoteType(domain, n, n[meta.numberField], txnTypeByRef.get(n[meta.numberField])),
    })),
    total,
    totalAmount: Number(sumResult._sum.amount ?? 0),
    page,
    pageSize: pageSize || total,
    totalPages: pageSize ? Math.ceil(total / pageSize) : 1,
  });
}

export async function createNote(
  domain: NoteDomain,
  session: SessionPayload,
  body: Record<string, any>
) {
  const meta = DOMAIN_META[domain];
  const partyIdRaw = body[meta.partyParam];
  const {
    invoiceNumber,
    billId,
    amount,
    date,
    description,
    currency = meta.defaultCurrency,
    type,
    debitAccountId,
    creditAccountId,
  } = body;

  const partyId = parseInt(String(partyIdRaw), 10);
  await assertOrgParty(domain, session, partyId);

  let resolvedInvoiceId: number | null = null;
  if (domain === "credit" && invoiceNumber) {
    const found = await prisma.invoice.findFirst({
      where: orgWhere(session, { invoiceNumber: String(invoiceNumber) }),
      select: { id: true },
    });
    resolvedInvoiceId = found?.id ?? null;
  } else if (domain === "debit" && billId) {
    const bill = await prisma.invoice.findFirst({
      where: orgWhere(session, { id: parseInt(String(billId), 10), profile: "Vendor" }),
      select: { id: true },
    });
    if (!bill) throw new HttpError(404, "Bill not found");
    resolvedInvoiceId = bill.id;
  }

  if (!partyIdRaw || !amount || !date) {
    throw new HttpError(400, `${meta.partyLabel}, amount, and date are required`);
  }
  const amt = Number(amount);
  if (!Number.isFinite(amt) || amt <= 0) throw new HttpError(400, "Amount must be a positive number");

  const entryType: AdjustmentType =
    domain === "credit" ? (type === "DEBIT" ? "DEBIT" : "CREDIT") : type === "CREDIT" ? "CREDIT" : "DEBIT";

  let debitAccId: number;
  let creditAccId: number;
  if (debitAccountId && creditAccountId) {
    const [da, ca] = await Promise.all([
      findOrgChartAccount(session, parseInt(String(debitAccountId), 10)),
      findOrgChartAccount(session, parseInt(String(creditAccountId), 10)),
    ]);
    if (!da || !ca) throw new HttpError(400, "Invalid account IDs provided");
    debitAccId = da.id;
    creditAccId = ca.id;
  } else {
    const defaults = await resolveDefaultAccountIds(domain, session);
    const debitCash =
      (domain === "credit" && entryType === "DEBIT") ||
      (domain === "debit" && entryType === "CREDIT");
    debitAccId = debitCash ? defaults.cashId : defaults.expenseId;
    creditAccId = debitCash ? defaults.revenueId : defaults.cashId;
  }

  const seqKey = entryType === "DEBIT" ? "debit_note" : "credit_note";
  const [nextSeq, nextEntryNumber] = await Promise.all([
    nextSequenceNumber(prisma, session.organizationId, seqKey),
    nextJournalEntryNumber(prisma, session.organizationId),
  ]);
  const noteNumber = formatAdjustmentReference(entryType, nextSeq);
  const parsedDate = parseDateInputAsLocalDate(date);
  await assertPeriodOpen(session.organizationId, parsedDate, `create ${meta.label.toLowerCase()}`);
  const lineDesc = normalizeNoteLineDescription(
    entryType === "DEBIT" ? "debit" : "credit",
    description,
    noteNumber
  );

  const created = await prisma.$transaction(async (tx) => {
    const note =
      domain === "credit"
        ? await tx.creditNote.create({
            data: {
              organizationId: session.organizationId,
              creditNoteNumber: noteNumber,
              invoiceId: resolvedInvoiceId,
              customerId: partyId,
              type: entryType,
              amount: amt,
              date: parsedDate,
              description: lineDesc,
              currency,
            },
            include: noteInclude("credit"),
          })
        : await tx.debitNote.create({
            data: {
              organizationId: session.organizationId,
              debitNoteNumber: noteNumber,
              billId: resolvedInvoiceId,
              vendorId: partyId,
              type: entryType,
              amount: amt,
              date: parsedDate,
              description: lineDesc,
              currency,
            },
            include: noteInclude("debit"),
          });

    const docLabel =
      domain === "credit"
        ? invoiceNumber ? `Invoice ${invoiceNumber}` : undefined
        : billId ? `Bill ${billId}` : undefined;

    await tx.payment.create({
      data: buildPaymentCreateData(
        domain,
        entryType,
        session.organizationId,
        partyId,
        amt,
        parsedDate,
        noteNumber,
        lineDesc,
        docLabel
      ),
    });

    const journalEntry = await tx.journalEntry.create({
      data: {
        organizationId: session.organizationId,
        entryNumber: nextEntryNumber,
        date: parsedDate,
        description: lineDesc,
        reference: noteNumber,
        totalDebit: Math.abs(amt),
        totalCredit: Math.abs(amt),
        isPosted: true,
        postedAt: parsedDate,
      },
    });

    await tx.journalEntryLine.createMany({
      data: [
        {
          organizationId: session.organizationId,
          journalEntryId: journalEntry.id,
          accountId: debitAccId,
          debitAmount: Math.abs(amt),
          creditAmount: 0,
          description: lineDesc,
          reference: noteNumber,
        },
        {
          organizationId: session.organizationId,
          journalEntryId: journalEntry.id,
          accountId: creditAccId,
          debitAmount: 0,
          creditAmount: Math.abs(amt),
          description: lineDesc,
          reference: noteNumber,
        },
      ],
    });

    if (domain === "credit") {
      await addCustomerTransaction(
        tx,
        partyId,
        entryType,
        amt,
        lineDesc,
        noteNumber,
        invoiceNumber ? String(invoiceNumber) : undefined,
        parsedDate,
        session.organizationId
      );
    } else {
      const billRef = (note as any).bill?.invoiceNumber || (billId ? `Bill ${billId}` : undefined);
      await addVendorTransaction(
        tx,
        partyId,
        entryType,
        amt,
        lineDesc,
        noteNumber,
        billRef,
        parsedDate,
        session.organizationId
      );
    }
    return note;
  });

  return ok(created, 201);
}

export async function getNoteById(domain: NoteDomain, session: SessionPayload, id: number) {
  const meta = DOMAIN_META[domain];
  const note: any =
    domain === "credit"
      ? await findOrgCreditNote(session, id, noteInclude("credit"))
      : await findOrgDebitNote(session, id, noteInclude("debit"));
  if (!note) throw new HttpError(404, `${meta.label} not found`);

  const noteNumber: string = note[meta.numberField];
  const txDelegate = (domain === "credit" ? prisma.customerTransaction : prisma.vendorTransaction) as any;
  const [journalEntry, linkedTxn] = await Promise.all([
    prisma.journalEntry.findFirst({
      where: orgWhere(session, {
        OR: [{ reference: noteNumber }, { description: { contains: noteNumber } }],
      }),
      include: { lines: true },
    }),
    txDelegate.findFirst({
      where: orgWhere(session, { reference: noteNumber }),
      select: { type: true },
    }),
  ]);

  const debitAccountId = journalEntry?.lines?.find((l) => Number(l.debitAmount) > 0)?.accountId ?? null;
  const creditAccountId = journalEntry?.lines?.find((l) => Number(l.creditAmount) > 0)?.accountId ?? null;
  const type = resolveNoteType(domain, note, noteNumber, linkedTxn?.type);
  const shared = {
    id: note.id,
    amount: note.amount,
    date: note.date.toISOString(),
    description: note.description,
    descriptionDetail: extractNoteDetailDescription(note.description),
    currency: note.currency,
    type,
    kind: type === "DEBIT" ? "debit" : "credit",
    debitAccountId,
    creditAccountId,
  };

  return ok(
    domain === "credit"
      ? {
          ...shared,
          creditNoteNumber: note.creditNoteNumber,
          invoiceId: note.invoiceId,
          invoiceNumber: note.invoice?.invoiceNumber ?? null,
          customerId: note.customerId,
          customer: note.customer,
          invoice: note.invoice,
        }
      : {
          ...shared,
          debitNoteNumber: note.debitNoteNumber,
          billId: note.billId,
          billInvoiceNumber: note.bill?.invoiceNumber ?? null,
          vendorId: note.vendorId,
          vendor: note.vendor,
          bill: note.bill,
        }
  );
}

export async function updateNoteById(
  domain: NoteDomain,
  session: SessionPayload,
  id: number,
  body: Record<string, any>
) {
  const meta = DOMAIN_META[domain];
  const note: any =
    domain === "credit"
      ? await findOrgCreditNote(session, id, { invoice: { select: { invoiceNumber: true } } })
      : await findOrgDebitNote(session, id, { bill: { select: { invoiceNumber: true } } });
  if (!note) throw new HttpError(404, `${meta.label} not found`);

  const partyId: number | null = note[meta.partyParam];
  if (partyId == null) throw new HttpError(400, `${meta.label} has no ${meta.partyRelation}`);

  const noteNumber: string = note[meta.numberField];
  const txDelegate = (domain === "credit" ? prisma.customerTransaction : prisma.vendorTransaction) as any;
  const linkedTxn = await txDelegate.findFirst({
    where: orgWhere(session, { reference: noteNumber }),
    select: { type: true },
  });
  const type = resolveNoteType(domain, note, noteNumber, linkedTxn?.type, body.type);
  const kind = type === "DEBIT" ? "debit" : "credit";

  const oldAmount = Number(note.amount);
  const newAmount =
    body.amount !== undefined && body.amount !== null && body.amount !== ""
      ? Math.abs(parseFloat(String(body.amount)))
      : oldAmount;
  if (Number.isNaN(newAmount) || newAmount < 0) throw new HttpError(400, "Invalid amount");

  const newDate =
    body.date !== undefined && body.date !== null && body.date !== ""
      ? parseDateInputAsLocalDate(body.date)
      : note.date;
  await assertPeriodOpen(session.organizationId, note.date, `update ${meta.label.toLowerCase()}`);
  await assertPeriodOpen(session.organizationId, newDate, `move ${meta.label.toLowerCase()} to date`);
  const lineDesc = normalizeNoteLineDescription(
    kind,
    body.description !== undefined ? String(body.description) : note.description ?? "",
    noteNumber
  );

  const parseOptInt = (v: unknown) =>
    v !== undefined && v !== null && v !== "" ? parseInt(String(v), 10) : null;
  const debitAccountId = parseOptInt(body.debitAccountId);
  const creditAccountId = parseOptInt(body.creditAccountId);
  if (debitAccountId !== null && creditAccountId !== null) {
    const [da, ca] = await Promise.all([
      findOrgChartAccount(session, debitAccountId),
      findOrgChartAccount(session, creditAccountId),
    ]);
    if (!da || !ca) throw new HttpError(400, "Invalid account IDs");
  }

  const amountDelta = newAmount - oldAmount;
  await prisma.$transaction(async (tx) => {
    const txModel = (domain === "credit" ? tx.customerTransaction : tx.vendorTransaction) as any;
    const partyModel = (domain === "credit" ? tx.customers : tx.vendors) as any;
    const noteModel = (domain === "credit" ? tx.creditNote : tx.debitNote) as any;

    const txn = await txModel.findFirst({
      where: orgWhere(session, { reference: noteNumber, [meta.partyParam]: partyId }),
    });
    if (amountDelta !== 0 && (txn?.type === "CREDIT" || txn?.type === "DEBIT")) {
      const party = await partyModel.findFirst({ where: orgWhere(session, { id: partyId }) });
      if (party) {
        const delta = computeNoteBalanceDelta(domain, txn.type, amountDelta) * Math.sign(amountDelta);
        await partyModel.update({
          where: { id: partyId },
          data: { currentBalance: (Number(party.currentBalance) || 0) + delta },
        });
      }
    }

    await noteModel.update({
      where: { id },
      data: { type, amount: newAmount, date: newDate, description: lineDesc },
    });

    await tx.payment.updateMany({
      where: orgWhere(session, { reference: noteNumber }),
      data:
        domain === "credit"
          ? {
              amount: newAmount,
              date: newDate,
              description: lineDesc,
              transactionType: type === "DEBIT" ? "INCOME" : "EXPENSE",
              category: type === "DEBIT" ? "Customer Adjustment" : "Customer Credit",
            }
          : {
              amount: newAmount,
              date: newDate,
              description: lineDesc,
              transactionType: type === "DEBIT" ? "EXPENSE" : "INCOME",
              category: type === "DEBIT" ? "Vendor Payment" : "Vendor Credit",
            },
    });

    const journalEntry = await tx.journalEntry.findFirst({
      where: orgWhere(session, {
        OR: [{ reference: noteNumber }, { description: { contains: noteNumber } }],
      }),
      include: { lines: true },
    });
    if (journalEntry) {
      await tx.journalEntry.update({
        where: { id: journalEntry.id },
        data: { date: newDate, description: lineDesc, totalDebit: newAmount, totalCredit: newAmount, postedAt: newDate },
      });
      for (const line of journalEntry.lines) {
        const isDebit = Number(line.debitAmount) > 0;
        const accId = isDebit ? debitAccountId : creditAccountId;
        await tx.journalEntryLine.update({
          where: { id: line.id },
          data: {
            ...(accId !== null ? { accountId: accId } : {}),
            debitAmount: isDebit ? newAmount : 0,
            creditAmount: isDebit ? 0 : newAmount,
            description: lineDesc,
          },
        });
      }
    }

    if (txn) {
      await txModel.update({
        where: { id: txn.id },
        data: { type, amount: newAmount, description: lineDesc, createdAt: newDate },
      });
    } else {
      const invoiceRef =
        domain === "credit"
          ? note.invoice?.invoiceNumber || null
          : note.bill?.invoiceNumber || (note.billId ? `Bill ${note.billId}` : null);
      await txModel.create({
        data: {
          organizationId: session.organizationId,
          [meta.partyParam]: partyId,
          type,
          amount: newAmount,
          description: lineDesc,
          reference: noteNumber,
          invoice: invoiceRef,
          previousBalance: 0,
          newBalance: computeNoteBalanceDelta(domain, type, newAmount),
          createdAt: newDate,
        },
      });
    }
  });

  const updated =
    domain === "credit"
      ? await findOrgCreditNote(session, id, noteInclude("credit"))
      : await findOrgDebitNote(session, id, noteInclude("debit"));
  return ok(updated);
}

export async function deleteNoteById(domain: NoteDomain, session: SessionPayload, id: number) {
  const meta = DOMAIN_META[domain];
  const note: any =
    domain === "credit" ? await findOrgCreditNote(session, id) : await findOrgDebitNote(session, id);
  if (!note) throw new HttpError(404, `${meta.label} not found`);
  await assertPeriodOpen(session.organizationId, note.date, `delete ${meta.label.toLowerCase()}`);

  const noteNumber: string = note[meta.numberField];
  const partyId: number | null = note[meta.partyParam];

  await prisma.$transaction(async (tx) => {
    const jes = await tx.journalEntry.findMany({
      where: orgWhere(session, { reference: noteNumber }),
      select: { id: true },
    });
    if (jes.length > 0) {
      const jeIds = jes.map((e) => e.id);
      await tx.journalEntryLine.deleteMany({ where: { journalEntryId: { in: jeIds } } });
      await tx.journalEntry.deleteMany({ where: { id: { in: jeIds } } });
    }
    await tx.payment.deleteMany({ where: orgWhere(session, { reference: noteNumber }) });

    const txModel = (domain === "credit" ? tx.customerTransaction : tx.vendorTransaction) as any;
    const partyModel = (domain === "credit" ? tx.customers : tx.vendors) as any;
    const noteModel = (domain === "credit" ? tx.creditNote : tx.debitNote) as any;

    const linkedTxns: Array<{ amount: number; type: string }> = await txModel.findMany({
      where: orgWhere(session, { reference: noteNumber }),
    });
    if (linkedTxns.length > 0 && partyId) {
      const netEffect = linkedTxns.reduce(
        (sum, t) => sum + computeNoteBalanceDelta(domain, t.type === "DEBIT" ? "DEBIT" : "CREDIT", Number(t.amount) || 0),
        0
      );
      const party = await partyModel.findFirst({ where: orgWhere(session, { id: partyId }) });
      if (party) {
        await partyModel.update({
          where: { id: party.id },
          data: { currentBalance: (Number(party.currentBalance) || 0) - netEffect },
        });
      }
    }
    await txModel.deleteMany({ where: orgWhere(session, { reference: noteNumber }) });
    await noteModel.delete({ where: { id } });
  });

  return ok({ message: `${meta.label} deleted successfully` });
}

export async function searchNoteDocs(
  domain: NoteDomain,
  session: SessionPayload,
  searchParams: URLSearchParams
) {
  const meta = DOMAIN_META[domain];
  const partyIdRaw = searchParams.get(meta.partyParam) || "";
  const search = (searchParams.get("search") || "").trim();

  const where: Record<string, any> = orgWhere(session, { profile: meta.invoiceProfile });
  if (partyIdRaw) {
    const pid = parseInt(partyIdRaw, 10);
    await assertOrgParty(domain, session, pid);
    where[meta.partyParam] = pid;
  }
  if (!search) return ok({ [meta.docsListKey]: [] });

  where.OR = [
    { invoiceNumber: { contains: search } },
    { [meta.partyRelation]: { PersonName: { contains: search } } },
    { [meta.partyRelation]: { CompanyName: { contains: search } } },
  ];

  const rows = await prisma.invoice.findMany({
    where,
    select: {
      id: true,
      invoiceNumber: true,
      invoiceDate: true,
      totalAmount: true,
      currency: true,
      [meta.partyRelation]: { select: PARTY_SELECT },
    },
    orderBy: { invoiceDate: "desc" },
    take: 100,
  });

  return ok({ [meta.docsListKey]: rows });
}
