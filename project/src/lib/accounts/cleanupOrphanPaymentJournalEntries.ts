import { prisma } from "@/lib/prisma";
import type { SessionPayload } from "@/lib/core/auth";

function paymentIdFromReference(ref: string | null | undefined): number | null {
  if (!ref) return null;
  const m = /^(?:Payment|PAY)-(\d+)$/i.exec(ref.trim());
  if (!m) return null;
  const id = parseInt(m[1], 10);
  return Number.isNaN(id) ? null : id;
}

/**
 * Deletes only JEs whose reference is exactly Payment-{id} or PAY-{id}
 * and that payment no longer exists.
 */
export async function cleanupOrphanPaymentJournalEntries(session: SessionPayload): Promise<number> {
  const jes = await prisma.journalEntry.findMany({
    where: {
      organizationId: session.organizationId,
      OR: [{ reference: { startsWith: "Payment-" } }, { reference: { startsWith: "PAY-" } }],
    },
    select: { id: true, reference: true },
  });

  const paymentIds = new Set<number>();
  const paired: Array<{ id: number; pid: number }> = [];
  for (const je of jes) {
    const pid = paymentIdFromReference(je.reference);
    if (pid != null) {
      paymentIds.add(pid);
      paired.push({ id: je.id, pid });
    }
  }
  if (paired.length === 0) return 0;

  const existing = await prisma.payment.findMany({
    where: { organizationId: session.organizationId, id: { in: [...paymentIds] } },
    select: { id: true },
  });
  const existingIds = new Set(existing.map((p) => p.id));
  const orphanIds = paired.filter((x) => !existingIds.has(x.pid)).map((x) => x.id);
  if (orphanIds.length === 0) return 0;

  await prisma.$transaction(async (tx) => {
    await tx.journalEntryLine.deleteMany({ where: { journalEntryId: { in: orphanIds } } });
    await tx.journalEntry.deleteMany({ where: { id: { in: orphanIds } } });
  });
  return orphanIds.length;
}

export async function cleanupOrphanPaymentJournalEntriesAfterDelete(session: SessionPayload): Promise<number> {
  return cleanupOrphanPaymentJournalEntries(session);
}

/** Find journal entries belonging to a specific payment (for edit/delete). */
export async function findJournalEntriesForPayment(
  session: SessionPayload,
  payment: {
    id: number;
    reference: string | null;
    amount: number;
    date: Date;
    category: string | null;
    invoice: string | null;
  }
) {
  const paymentKey = `Payment-${payment.id}`;
  const payKey = `PAY-${payment.id}`;
  return prisma.journalEntry.findMany({
    where: {
      organizationId: session.organizationId,
      OR: [
        { reference: paymentKey },
        { reference: payKey },
        { description: { contains: paymentKey } },
        { lines: { some: { reference: paymentKey } } },
        { lines: { some: { reference: payKey } } },
      ],
    },
    select: { id: true, entryNumber: true, reference: true },
  });
}
