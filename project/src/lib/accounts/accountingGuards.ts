import { prisma } from "@/lib/prisma";
import { HttpError } from "@/lib/api/handler";
import { money } from "@/lib/core/format";

const DAY_MS = 24 * 60 * 60 * 1000;
const LOCK_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export const ACCOUNTING_LOCK_KEY = (organizationId: number) =>
  `org${organizationId}:accounting_lock_date`;

function toYmd(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (LOCK_DATE_RE.test(trimmed)) return trimmed;
    if (/^\d{4}-\d{2}-\d{2}T/.test(trimmed)) return trimmed.slice(0, 10);
    const dt = new Date(trimmed);
    return Number.isNaN(dt.getTime()) ? null : dt.toISOString().slice(0, 10);
  }
  return Number.isNaN(value.getTime()) ? null : value.toISOString().slice(0, 10);
}

/** Pure check: returns true when `date` falls on or before `lockDate` (YYYY-MM-DD). */
export function isDateLocked(
  date: Date | string | null | undefined,
  lockDate: string | null | undefined
): boolean {
  if (!lockDate || !LOCK_DATE_RE.test(lockDate.trim())) return false;
  const ymd = toYmd(date);
  if (!ymd) return false;
  return ymd <= lockDate.trim();
}

export async function getAccountingLockDate(organizationId: number): Promise<string | null> {
  const row = await prisma.appSetting.findUnique({
    where: { key: ACCOUNTING_LOCK_KEY(organizationId) },
    select: { value: true },
  });
  const val = row?.value?.trim() || "";
  return LOCK_DATE_RE.test(val) ? val : null;
}

export async function setAccountingLockDate(
  organizationId: number,
  lockDate: string | null
): Promise<string | null> {
  const key = ACCOUNTING_LOCK_KEY(organizationId);
  const cleaned = lockDate?.trim() || "";
  if (!cleaned) {
    await prisma.appSetting.deleteMany({ where: { key } });
    return null;
  }
  if (!LOCK_DATE_RE.test(cleaned)) {
    throw new HttpError(400, "Lock date must be in YYYY-MM-DD format.");
  }
  await prisma.appSetting.upsert({
    where: { key },
    create: { key, value: cleaned },
    update: { value: cleaned },
  });
  return cleaned;
}

export async function assertPeriodOpen(
  organizationId: number,
  date: Date | string | null | undefined,
  actionLabel = "modify accounting records"
): Promise<void> {
  const lockDate = await getAccountingLockDate(organizationId);
  if (isDateLocked(date, lockDate)) {
    const ymd = toYmd(date) ?? String(date ?? "");
    throw new HttpError(
      423,
      `Accounting period is locked through ${lockDate}. Cannot ${actionLabel} dated ${ymd}. Unlock or adjust the Period Lock in Accounting Health to continue.`,
      { code: "PERIOD_LOCKED", lockDate, attemptedDate: ymd }
    );
  }
}

/**
 * Pure reference overlap detector.
 * Returns true for exact case-insensitive matches, or when alphanumeric-normalized
 * references of length >= 6 share a suffix/substring (e.g. "061388" vs "13061388").
 */
export function referencesOverlap(
  refA: string | null | undefined,
  refB: string | null | undefined
): boolean {
  if (!refA || !refB) return false;
  const rawA = refA.trim().toLowerCase();
  const rawB = refB.trim().toLowerCase();
  if (!rawA || !rawB) return false;
  // Ignore generic placeholder references
  if (/^(0+|online|cash|counter|ibft|none|n\/a|-+)$/.test(rawA)) return false;
  if (/^(0+|online|cash|counter|ibft|none|n\/a|-+)$/.test(rawB)) return false;
  if (rawA === rawB) return true;

  const normA = rawA.replace(/[^a-z0-9]/g, "");
  const normB = rawB.replace(/[^a-z0-9]/g, "");
  if (normA.length >= 6 && normB.length >= 6) {
    if (normA.endsWith(normB) || normB.endsWith(normA)) return true;
  }
  return false;
}

export interface DuplicatePaymentCandidate {
  id: number;
  date: string;
  amount: number;
  reference: string | null;
  invoice: string | null;
  reason: "same_amount_and_date" | "overlapping_reference";
}

export interface DuplicateCheckParams {
  organizationId: number;
  transactionType: "INCOME" | "EXPENSE";
  partyId: number | null | undefined;
  amount: number;
  date: Date;
  reference?: string | null;
  excludePaymentId?: number;
  allowDuplicate?: boolean;
}

export async function findLikelyDuplicatePayments(
  prismaClient: any,
  params: DuplicateCheckParams
): Promise<DuplicatePaymentCandidate[]> {
  if (!params.partyId || !Number.isFinite(params.amount) || params.amount <= 0) {
    return [];
  }
  const isIncome = params.transactionType === "INCOME";
  const partyFilter = isIncome
    ? { fromCustomerId: params.partyId }
    : { toVendorId: params.partyId };

  const minDate = new Date(params.date.getTime() - 2 * DAY_MS);
  const maxDate = new Date(params.date.getTime() + 2 * DAY_MS);
  const windowStart = new Date(params.date.getTime() - 180 * DAY_MS);

  const candidates: Array<{
    id: number;
    date: Date;
    amount: unknown;
    reference: string | null;
    invoice: string | null;
  }> = await prismaClient.payment.findMany({
    where: {
      organizationId: params.organizationId,
      transactionType: params.transactionType,
      ...partyFilter,
      ...(params.excludePaymentId != null ? { id: { not: params.excludePaymentId } } : {}),
      date: { gte: windowStart },
    },
    select: { id: true, date: true, amount: true, reference: true, invoice: true },
    orderBy: { date: "desc" },
  });

  const hits: DuplicatePaymentCandidate[] = [];
  for (const row of candidates) {
    const rowAmt = money(row.amount);
    const sameAmount = Math.abs(rowAmt - params.amount) <= 0.01;
    const within2Days = row.date >= minDate && row.date <= maxDate;
    const refOverlap = referencesOverlap(params.reference, row.reference);

    if (refOverlap) {
      hits.push({
        id: row.id,
        date: row.date.toISOString().slice(0, 10),
        amount: rowAmt,
        reference: row.reference,
        invoice: row.invoice,
        reason: "overlapping_reference",
      });
    } else if (sameAmount && within2Days) {
      hits.push({
        id: row.id,
        date: row.date.toISOString().slice(0, 10),
        amount: rowAmt,
        reference: row.reference,
        invoice: row.invoice,
        reason: "same_amount_and_date",
      });
    }
  }
  return hits;
}

export async function assertNoDuplicatePayment(
  prismaClient: any,
  params: DuplicateCheckParams
): Promise<void> {
  if (params.allowDuplicate) return;
  const duplicates = await findLikelyDuplicatePayments(prismaClient, params);
  if (duplicates.length > 0) {
    const first = duplicates[0];
    const summary =
      first.reason === "overlapping_reference"
        ? `Reference "${params.reference}" overlaps existing payment #${first.id} (ref "${first.reference}", ${first.amount}, ${first.date}).`
        : `A payment of ${first.amount} already exists on ${first.date} (payment #${first.id}, ref "${first.reference || "-"}").`;
    throw new HttpError(
      409,
      `Possible duplicate payment detected. ${summary}`,
      { code: "POSSIBLE_DUPLICATE_PAYMENT", duplicates }
    );
  }
}
