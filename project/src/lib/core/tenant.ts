import { prisma } from "@/lib/prisma";
import type { SessionPayload } from "@/lib/core/auth";
import { nextJournalEntryNumber } from "@/lib/sequences";

export { nextJournalEntryNumber };

type WhereExtra = Record<string, unknown>;

/** Standard tenant filter — use on every find/update/delete for tenant-owned rows. */
export function orgWhere(session: SessionPayload, extra: WhereExtra = {}) {
  return { organizationId: session.organizationId, ...extra };
}

/** For creates — never trust organizationId from client body. */
export function orgData<T extends Record<string, unknown>>(
  session: SessionPayload,
  data: T
): T & { organizationId: number } {
  return { ...data, organizationId: session.organizationId };
}

/** Generic org-scoped row lookup by id for any Prisma delegate carrying organizationId. */
export async function findOrgRecord<T>(
  delegate: { findFirst: (args: any) => Promise<T | null> },
  session: SessionPayload,
  id: number,
  extra: WhereExtra = {},
  include?: Record<string, unknown>
): Promise<T | null> {
  return delegate.findFirst({
    where: orgWhere(session, { id, ...extra }),
    ...(include ? { include } : {}),
  });
}

export async function findOrgChartAccount(session: SessionPayload, accountId: number) {
  return prisma.chartOfAccount.findFirst({
    where: orgWhere(session, { id: accountId }),
  });
}

export async function findOrgChartAccountByFilter(
  session: SessionPayload,
  extra: WhereExtra = {}
) {
  return prisma.chartOfAccount.findFirst({
    where: orgWhere(session, extra),
  });
}

export async function findOrgChartAccountByCode(session: SessionPayload, code: string) {
  return prisma.chartOfAccount.findFirst({
    where: orgWhere(session, { code }),
  });
}

export async function findOrgCreditNote(
  session: SessionPayload,
  creditNoteId: number,
  include?: any
) {
  return prisma.creditNote.findFirst({
    where: { id: creditNoteId, customer: { organizationId: session.organizationId } },
    include,
  });
}

export function creditNoteOrgFilter(session: SessionPayload) {
  return { customer: { organizationId: session.organizationId } };
}

export async function findOrgDebitNote(
  session: SessionPayload,
  debitNoteId: number,
  include?: any
) {
  return prisma.debitNote.findFirst({
    where: { id: debitNoteId, vendor: { organizationId: session.organizationId } },
    include,
  });
}

export function debitNoteOrgFilter(session: SessionPayload) {
  return { vendor: { organizationId: session.organizationId } };
}

export async function findOrgInvoice(
  session: SessionPayload,
  invoiceId: number,
  extra: WhereExtra = {},
  include?: any
) {
  return prisma.invoice.findFirst({
    where: orgWhere(session, { id: invoiceId, ...extra }),
    include,
  });
}

export async function findOrgInvoiceByNumber(
  session: SessionPayload,
  invoiceNumber: string
) {
  return prisma.invoice.findFirst({
    where: orgWhere(session, { invoiceNumber }),
    include: { customer: true, vendor: true },
  });
}

export async function findOrgJournalEntry(
  session: SessionPayload,
  entryId: number,
  include?: any
) {
  return prisma.journalEntry.findFirst({
    where: orgWhere(session, { id: entryId }),
    include,
  });
}

export async function findOrgPayment(session: SessionPayload, paymentId: number) {
  return prisma.payment.findFirst({
    where: orgWhere(session, { id: paymentId }),
  });
}
