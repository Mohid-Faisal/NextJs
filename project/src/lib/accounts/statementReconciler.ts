import { money, parseAmount, parseFlexibleDate, round2 } from "@/lib/core/format";

export interface StatementRowInput {
  date?: unknown;
  trackingId?: unknown;
  invoiceNumber?: unknown;
  reference?: unknown;
  debit?: unknown;
  credit?: unknown;
  amount?: unknown;
  description?: unknown;
}

export interface DbInvoiceForReconcile {
  id: number;
  invoiceNumber: string;
  trackingNumber: string | null;
  totalAmount: number;
  invoiceDate: string;
  status: string;
  cosPending?: boolean;
}

export interface DbPaymentForReconcile {
  id: number;
  date: string;
  amount: number;
  reference: string | null;
  invoice: string | null;
}

export interface ReconcileResult {
  summary: {
    statementBillRows: number;
    statementPaymentRows: number;
    matchedCount: number;
    amountMismatchCount: number;
    missingInAppCount: number;
    extraInAppCount: number;
    statementTotalDebits: number;
    appTotalInvoices: number;
    statementTotalCredits: number;
    appTotalPayments: number;
    debitVariance: number;
    creditVariance: number;
  };
  matchedBills: Array<{
    trackingId: string;
    invoiceNumber: string;
    statementAmount: number;
    appAmount: number;
  }>;
  amountMismatches: Array<{
    trackingId: string;
    invoiceNumber: string;
    statementAmount: number;
    appAmount: number;
    diff: number;
    status: string;
    cosPending?: boolean;
  }>;
  missingInApp: Array<{
    trackingId: string;
    invoiceNumber: string;
    date: string;
    amount: number;
    description: string;
  }>;
  extraInApp: Array<{
    invoiceNumber: string;
    trackingNumber: string;
    date: string;
    amount: number;
    status: string;
  }>;
  paymentComparison: {
    matchedPayments: number;
    unmatchedStatementPayments: Array<{ date: string; reference: string; amount: number }>;
    unmatchedAppPayments: Array<{ id: number; date: string; reference: string; amount: number }>;
  };
}

const normKey = (v: unknown) =>
  String(v ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

export function reconcileVendorStatement(
  rows: StatementRowInput[],
  dbInvoices: DbInvoiceForReconcile[],
  dbPayments: DbPaymentForReconcile[]
): ReconcileResult {
  const byTracking = new Map<string, DbInvoiceForReconcile>();
  const byInvNum = new Map<string, DbInvoiceForReconcile>();
  for (const inv of dbInvoices) {
    const tk = normKey(inv.trackingNumber);
    if (tk && !byTracking.has(tk)) byTracking.set(tk, inv);
    const ik = normKey(inv.invoiceNumber);
    if (ik && !byInvNum.has(ik)) byInvNum.set(ik, inv);
  }

  const matchedInvIds = new Set<number>();
  const matchedBills: ReconcileResult["matchedBills"] = [];
  const amountMismatches: ReconcileResult["amountMismatches"] = [];
  const missingInApp: ReconcileResult["missingInApp"] = [];
  const stmtPayments: Array<{ date: string; reference: string; amount: number }> = [];

  let statementTotalDebits = 0;
  let statementTotalCredits = 0;
  let statementBillRows = 0;

  for (const row of rows) {
    const rawDebit = parseAmount(row.debit);
    const rawCredit = parseAmount(row.credit);
    const rawAmt = parseAmount(row.amount);
    const debit = rawDebit !== null && rawDebit > 0 ? round2(rawDebit) : 0;
    const credit = rawCredit !== null && rawCredit > 0 ? round2(rawCredit) : 0;
    const billAmt = debit > 0 ? debit : credit === 0 && rawAmt !== null && rawAmt > 0 ? round2(rawAmt) : 0;

    const dt = parseFlexibleDate(row.date);
    const dateStr = dt ? dt.toISOString().slice(0, 10) : String(row.date ?? "").trim();
    const trkRaw = String(row.trackingId ?? "").trim();
    const invRaw = String(row.invoiceNumber ?? "").trim();
    const refRaw = String(row.reference ?? "").trim();
    const descRaw = String(row.description ?? "").trim();

    if (billAmt > 0) {
      statementBillRows++;
      statementTotalDebits = round2(statementTotalDebits + billAmt);
      const match =
        (normKey(trkRaw) ? byTracking.get(normKey(trkRaw)) : undefined) ??
        (normKey(invRaw) ? byInvNum.get(normKey(invRaw)) : undefined) ??
        (normKey(refRaw) ? byTracking.get(normKey(refRaw)) ?? byInvNum.get(normKey(refRaw)) : undefined);

      if (!match) {
        missingInApp.push({
          trackingId: trkRaw || "-",
          invoiceNumber: invRaw || "-",
          date: dateStr || "-",
          amount: billAmt,
          description: descRaw,
        });
      } else {
        matchedInvIds.add(match.id);
        const appAmt = round2(money(match.totalAmount));
        const diff = round2(billAmt - appAmt);
        if (Math.abs(diff) <= 1) {
          matchedBills.push({
            trackingId: match.trackingNumber || trkRaw || "-",
            invoiceNumber: match.invoiceNumber,
            statementAmount: billAmt,
            appAmount: appAmt,
          });
        } else {
          amountMismatches.push({
            trackingId: match.trackingNumber || trkRaw || "-",
            invoiceNumber: match.invoiceNumber,
            statementAmount: billAmt,
            appAmount: appAmt,
            diff,
            status: match.status,
            cosPending: match.cosPending,
          });
        }
      }
    }

    if (credit > 0) {
      statementTotalCredits = round2(statementTotalCredits + credit);
      stmtPayments.push({ date: dateStr || "-", reference: refRaw || invRaw || "-", amount: credit });
    }
  }

  const extraInApp = dbInvoices
    .filter((i) => !matchedInvIds.has(i.id))
    .map((i) => ({
      invoiceNumber: i.invoiceNumber,
      trackingNumber: i.trackingNumber || "-",
      date: i.invoiceDate.slice(0, 10),
      amount: round2(money(i.totalAmount)),
      status: i.status,
    }));

  // Match statement payments against DB payments by reference or amount+date
  const usedAppPayIds = new Set<number>();
  const unmatchedStatementPayments: ReconcileResult["paymentComparison"]["unmatchedStatementPayments"] = [];
  let matchedPayments = 0;

  for (const sp of stmtPayments) {
    const spRef = normKey(sp.reference);
    const hit =
      (spRef && spRef.length >= 4
        ? dbPayments.find(
            (ap) =>
              !usedAppPayIds.has(ap.id) &&
              Math.abs(money(ap.amount) - sp.amount) <= 1 &&
              (normKey(ap.reference) === spRef ||
                (spRef.length >= 6 &&
                  normKey(ap.reference).length >= 6 &&
                  (normKey(ap.reference).endsWith(spRef) || spRef.endsWith(normKey(ap.reference)))))
          )
        : undefined) ??
      dbPayments.find(
        (ap) =>
          !usedAppPayIds.has(ap.id) &&
          Math.abs(money(ap.amount) - sp.amount) <= 1 &&
          ap.date.slice(0, 10) === sp.date
      ) ??
      dbPayments.find((ap) => !usedAppPayIds.has(ap.id) && Math.abs(money(ap.amount) - sp.amount) <= 1);

    if (hit) {
      usedAppPayIds.add(hit.id);
      matchedPayments++;
    } else {
      unmatchedStatementPayments.push(sp);
    }
  }

  const unmatchedAppPayments = dbPayments
    .filter((ap) => !usedAppPayIds.has(ap.id))
    .map((ap) => ({
      id: ap.id,
      date: ap.date.slice(0, 10),
      reference: ap.reference || "-",
      amount: round2(money(ap.amount)),
    }));

  const appTotalInvoices = round2(dbInvoices.reduce((s, i) => s + money(i.totalAmount), 0));
  const appTotalPayments = round2(dbPayments.reduce((s, p) => s + money(p.amount), 0));

  return {
    summary: {
      statementBillRows,
      statementPaymentRows: stmtPayments.length,
      matchedCount: matchedBills.length,
      amountMismatchCount: amountMismatches.length,
      missingInAppCount: missingInApp.length,
      extraInAppCount: extraInApp.length,
      statementTotalDebits,
      appTotalInvoices,
      statementTotalCredits,
      appTotalPayments,
      debitVariance: round2(statementTotalDebits - appTotalInvoices),
      creditVariance: round2(statementTotalCredits - appTotalPayments),
    },
    matchedBills,
    amountMismatches,
    missingInApp,
    extraInApp,
    paymentComparison: {
      matchedPayments,
      unmatchedStatementPayments,
      unmatchedAppPayments,
    },
  };
}
