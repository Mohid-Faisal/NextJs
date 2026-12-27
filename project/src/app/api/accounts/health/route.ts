import { prisma } from "@/lib/prisma";
import { createHandler, ok } from "@/lib/api/handler";
import { orgWhere } from "@/lib/core/tenant";
import { money, round2 } from "@/lib/core/format";
import { getAccountingLockDate, referencesOverlap } from "@/lib/accounts/accountingGuards";
import { OUTSTANDING_INVOICE_STATUSES } from "@/lib/stateMachines";

const DAY_MS = 24 * 60 * 60 * 1000;
const SUMMARY_CACHE_TTL_MS = 120_000;
const PENDING_COS_CAP = 250;
const DUPLICATE_PAYMENTS_CAP = 100;

type HealthSummary = {
  pendingCosCount: number;
  inflatedCosCount: number;
  partyDriftCount: number;
  invoiceStatusMismatchCount: number;
  unbalancedJeCount: number;
  duplicatePaymentCount: number;
  totalActionable: number;
  lockDate: string | null;
};

type CacheEntry = { data: HealthSummary; expiresAt: number };
const summaryCache = new Map<number, CacheEntry>();
const inflightSummary = new Map<number, Promise<HealthSummary>>();

function pruneExpiredCache(now: number) {
  if (summaryCache.size <= 100) return;
  for (const [key, entry] of summaryCache) {
    if (entry.expiresAt <= now) summaryCache.delete(key);
  }
}

export const GET = createHandler(
  { permission: "view_revenue", errorMessage: "Failed to run accounting health check" },
  async ({ session, searchParams }) => {
    const summaryOnly = searchParams.get("summary") === "true";
    const fresh = searchParams.get("fresh") === "true";
    const orgId = session.organizationId;
    const now = Date.now();

    if (summaryOnly && !fresh) {
      const cached = summaryCache.get(orgId);
      if (cached && cached.expiresAt > now) {
        return ok(cached.data);
      }
      const existingInflight = inflightSummary.get(orgId);
      if (existingInflight) {
        return ok(await existingInflight);
      }
    }

    const computeHealth = async () => {

    const since18m = new Date(now - 548 * DAY_MS);
    const since12m = new Date(now - 365 * DAY_MS);

    const pendingCosWhere = orgWhere(session, {
      OR: [{ cosPending: true }, { invoices: { some: { profile: "Vendor", status: "Pending Cost" } } }],
    });

    const [
      lockDate,
      pendingCosResult,
      inflatedCosResult,
      vendors,
      customers,
      vendorTxGroups,
      customerTxGroups,
      vendorInvGroups,
      customerInvGroups,
      vendorOpenInvGroups,
      customerOpenInvGroups,
      vendorPayGroups,
      customerPayGroups,
      unbalancedJeResult,
      recentPayments,
    ] = await Promise.all([
      getAccountingLockDate(orgId),
      summaryOnly
        ? prisma.shipment.count({ where: pendingCosWhere })
        : prisma.shipment.findMany({
            where: pendingCosWhere,
            select: {
              id: true,
              invoiceNumber: true,
              trackingId: true,
              vendor: true,
              recipientName: true,
              destination: true,
              weight: true,
              totalWeight: true,
              totalCost: true,
              cos: true,
              cosPending: true,
              shipmentDate: true,
              invoices: { where: { profile: "Vendor" }, select: { id: true, invoiceNumber: true, status: true } },
            },
            orderBy: { shipmentDate: "desc" },
            take: PENDING_COS_CAP,
          }),
      summaryOnly
        ? prisma.$queryRaw<Array<{ cnt: bigint | number }>>`
            SELECT COUNT(*) AS cnt
            FROM Shipment
            WHERE organizationId = ${orgId}
              AND cosPending = 0
              AND cos > 0
              AND totalCost > 0
              AND shipmentDate >= ${since18m}
              AND cos >= totalCost
          `
        : prisma.$queryRaw<
            Array<{
              id: number;
              invoiceNumber: string | null;
              trackingId: string | null;
              vendor: string | null;
              recipientName: string;
              cos: unknown;
              totalCost: unknown;
              shipmentDate: Date;
            }>
          >`
            SELECT id, invoiceNumber, trackingId, vendor, recipientName, cos, totalCost, shipmentDate
            FROM Shipment
            WHERE organizationId = ${orgId}
              AND cosPending = 0
              AND cos > 0
              AND totalCost > 0
              AND shipmentDate >= ${since18m}
              AND cos >= totalCost
            ORDER BY shipmentDate DESC
          `,
      prisma.vendors.findMany({
        where: orgWhere(session),
        select: summaryOnly ? { id: true, currentBalance: true } : { id: true, CompanyName: true, currentBalance: true },
      }),
      prisma.customers.findMany({
        where: orgWhere(session),
        select: summaryOnly ? { id: true, currentBalance: true } : { id: true, CompanyName: true, currentBalance: true },
      }),
      prisma.vendorTransaction.groupBy({
        by: ["vendorId", "type"],
        where: orgWhere(session),
        _sum: { amount: true },
      }),
      prisma.customerTransaction.groupBy({
        by: ["customerId", "type"],
        where: orgWhere(session),
        _sum: { amount: true },
      }),
      prisma.invoice.groupBy({
        by: ["vendorId"],
        where: orgWhere(session, { profile: "Vendor", vendorId: { not: null }, status: { not: "Cancelled" } }),
        _sum: { totalAmount: true },
      }),
      prisma.invoice.groupBy({
        by: ["customerId"],
        where: orgWhere(session, { profile: "Customer", customerId: { not: null }, status: { not: "Cancelled" } }),
        _sum: { totalAmount: true },
      }),
      prisma.invoice.groupBy({
        by: ["vendorId", "status"],
        where: orgWhere(session, {
          profile: "Vendor",
          vendorId: { not: null },
          status: { in: [...OUTSTANDING_INVOICE_STATUSES] },
          totalAmount: { gt: 0 },
        }),
        _count: { _all: true },
        _sum: { totalAmount: true },
      }),
      prisma.invoice.groupBy({
        by: ["customerId", "status"],
        where: orgWhere(session, {
          profile: "Customer",
          customerId: { not: null },
          status: { in: [...OUTSTANDING_INVOICE_STATUSES] },
          totalAmount: { gt: 0 },
        }),
        _count: { _all: true },
        _sum: { totalAmount: true },
      }),
      prisma.payment.groupBy({
        by: ["toVendorId"],
        where: orgWhere(session, { transactionType: "EXPENSE", toVendorId: { not: null } }),
        _sum: { amount: true },
      }),
      prisma.payment.groupBy({
        by: ["fromCustomerId"],
        where: orgWhere(session, { transactionType: "INCOME", fromCustomerId: { not: null } }),
        _sum: { amount: true },
      }),
      summaryOnly
        ? prisma.$queryRaw<Array<{ cnt: bigint | number }>>`
            SELECT COUNT(*) AS cnt
            FROM JournalEntry
            WHERE organizationId = ${orgId}
              AND ABS(totalDebit - totalCredit) > 0.01
          `
        : prisma.$queryRaw<
            Array<{
              id: number;
              entryNumber: string;
              date: Date;
              reference: string | null;
              totalDebit: unknown;
              totalCredit: unknown;
              description: string;
            }>
          >`
            SELECT id, entryNumber, date, reference, totalDebit, totalCredit, description
            FROM JournalEntry
            WHERE organizationId = ${orgId}
              AND ABS(totalDebit - totalCredit) > 0.01
          `,
      prisma.payment.findMany({
        where: orgWhere(session, {
          date: { gte: since12m },
          OR: [
            { transactionType: "EXPENSE", toVendorId: { not: null } },
            { transactionType: "INCOME", fromCustomerId: { not: null } },
          ],
        }),
        select: summaryOnly
          ? {
              id: true,
              date: true,
              amount: true,
              transactionType: true,
              fromCustomerId: true,
              toVendorId: true,
              reference: true,
              invoice: true,
            }
          : {
              id: true,
              date: true,
              amount: true,
              transactionType: true,
              fromCustomerId: true,
              fromCustomer: true,
              toVendorId: true,
              toVendor: true,
              reference: true,
              invoice: true,
            },
        orderBy: [{ date: "asc" }, { id: "asc" }],
      }),
    ]);

    const pendingCosCount = summaryOnly
      ? Math.min(Number(pendingCosResult) || 0, PENDING_COS_CAP)
      : (pendingCosResult as Array<unknown>).length;

    const inflatedCosCount = summaryOnly
      ? Number((inflatedCosResult as Array<{ cnt: bigint | number }>)[0]?.cnt ?? 0)
      : (inflatedCosResult as Array<unknown>).length;

    const unbalancedJeCount = summaryOnly
      ? Number((unbalancedJeResult as Array<{ cnt: bigint | number }>)[0]?.cnt ?? 0)
      : (unbalancedJeResult as Array<unknown>).length;

    // Build party drift checks
    const partyDrift: Array<{
      partyType: "vendor" | "customer";
      partyId: number;
      name: string;
      storedBalance: number;
      ledgerNet: number;
      ledgerDebits: number;
      ledgerCredits: number;
      invoicesSum: number;
      paymentsSum: number;
      balanceDrift: number;
      debitDrift: number;
      creditDrift: number;
    }> = [];
    let partyDriftCount = 0;

    const vTxMap = new Map<number, { d: number; c: number }>();
    for (const r of vendorTxGroups) {
      const e = vTxMap.get(r.vendorId) ?? { d: 0, c: 0 };
      if (r.type === "DEBIT") e.d += money(r._sum.amount);
      else if (r.type === "CREDIT") e.c += money(r._sum.amount);
      vTxMap.set(r.vendorId, e);
    }
    const vOpenMap = new Map<number, { openCount: number; openSum: number; unpaidOnlySum: number }>();
    for (const r of vendorOpenInvGroups) {
      if (r.vendorId == null) continue;
      const e = vOpenMap.get(r.vendorId) ?? { openCount: 0, openSum: 0, unpaidOnlySum: 0 };
      const sumAmt = money(r._sum.totalAmount);
      e.openCount += r._count._all;
      e.openSum = round2(e.openSum + sumAmt);
      if (r.status !== "Partial") e.unpaidOnlySum = round2(e.unpaidOnlySum + sumAmt);
      vOpenMap.set(r.vendorId, e);
    }

    const cOpenMap = new Map<number, { openCount: number; openSum: number; unpaidOnlySum: number }>();
    for (const r of customerOpenInvGroups) {
      if (r.customerId == null) continue;
      const e = cOpenMap.get(r.customerId) ?? { openCount: 0, openSum: 0, unpaidOnlySum: 0 };
      const sumAmt = money(r._sum.totalAmount);
      e.openCount += r._count._all;
      e.openSum = round2(e.openSum + sumAmt);
      if (r.status !== "Partial") e.unpaidOnlySum = round2(e.unpaidOnlySum + sumAmt);
      cOpenMap.set(r.customerId, e);
    }

    const invoiceStatusMismatches: Array<{
      partyType: "vendor" | "customer";
      partyId: number;
      name: string;
      ledgerOwed: number;
      openCount: number;
      openSum: number;
      unpaidOnlySum: number;
    }> = [];
    let invoiceStatusMismatchCount = 0;

    const vInvMap = new Map(vendorInvGroups.map((r) => [r.vendorId!, money(r._sum.totalAmount)]));
    const vPayMap = new Map(vendorPayGroups.map((r) => [r.toVendorId!, money(r._sum.amount)]));

    for (const v of vendors) {
      const tx = vTxMap.get(v.id) ?? { d: 0, c: 0 };
      const ledgerNet = round2(tx.d - tx.c);
      const storedBalance = round2(money(v.currentBalance));
      const invoicesSum = round2(vInvMap.get(v.id) ?? 0);
      const paymentsSum = round2(vPayMap.get(v.id) ?? 0);
      const balanceDrift = round2(storedBalance - ledgerNet);
      const debitDrift = round2(tx.d - invoicesSum);
      const creditDrift = round2(tx.c - paymentsSum);
      if (Math.abs(balanceDrift) > 0.05 || Math.abs(debitDrift) > 0.05 || Math.abs(creditDrift) > 0.05) {
        partyDriftCount++;
        if (!summaryOnly) {
          partyDrift.push({
            partyType: "vendor",
            partyId: v.id,
            name: (v as { CompanyName?: string }).CompanyName ?? "",
            storedBalance,
            ledgerNet,
            ledgerDebits: round2(tx.d),
            ledgerCredits: round2(tx.c),
            invoicesSum,
            paymentsSum,
            balanceDrift,
            debitDrift,
            creditDrift,
          });
        }
      }

      const open = vOpenMap.get(v.id);
      if (open && open.openCount > 0) {
        const effectiveOwed = round2(Math.max(0, Math.max(invoicesSum - paymentsSum, tx.d - tx.c)));
        if (effectiveOwed <= 0.05 || open.unpaidOnlySum > effectiveOwed + 1) {
          invoiceStatusMismatchCount++;
          if (!summaryOnly) {
            invoiceStatusMismatches.push({
              partyType: "vendor",
              partyId: v.id,
              name: (v as { CompanyName?: string }).CompanyName ?? "",
              ledgerOwed: effectiveOwed,
              openCount: open.openCount,
              openSum: open.openSum,
              unpaidOnlySum: open.unpaidOnlySum,
            });
          }
        }
      }
    }

    const cTxMap = new Map<number, { d: number; c: number }>();
    for (const r of customerTxGroups) {
      const e = cTxMap.get(r.customerId) ?? { d: 0, c: 0 };
      if (r.type === "DEBIT") e.d += money(r._sum.amount);
      else if (r.type === "CREDIT") e.c += money(r._sum.amount);
      cTxMap.set(r.customerId, e);
    }
    const cInvMap = new Map(customerInvGroups.map((r) => [r.customerId!, money(r._sum.totalAmount)]));
    const cPayMap = new Map(customerPayGroups.map((r) => [r.fromCustomerId!, money(r._sum.amount)]));

    for (const c of customers) {
      const tx = cTxMap.get(c.id) ?? { d: 0, c: 0 };
      const ledgerNet = round2(tx.c - tx.d);
      const storedBalance = round2(money(c.currentBalance));
      const invoicesSum = round2(cInvMap.get(c.id) ?? 0);
      const paymentsSum = round2(cPayMap.get(c.id) ?? 0);
      const balanceDrift = round2(storedBalance - ledgerNet);
      const debitDrift = round2(tx.d - invoicesSum);
      const creditDrift = round2(tx.c - paymentsSum);
      if (Math.abs(balanceDrift) > 0.05 || Math.abs(debitDrift) > 0.05 || Math.abs(creditDrift) > 0.05) {
        partyDriftCount++;
        if (!summaryOnly) {
          partyDrift.push({
            partyType: "customer",
            partyId: c.id,
            name: (c as { CompanyName?: string }).CompanyName ?? "",
            storedBalance,
            ledgerNet,
            ledgerDebits: round2(tx.d),
            ledgerCredits: round2(tx.c),
            invoicesSum,
            paymentsSum,
            balanceDrift,
            debitDrift,
            creditDrift,
          });
        }
      }

      const open = cOpenMap.get(c.id);
      if (open && open.openCount > 0) {
        const effectiveOwed = round2(Math.max(0, Math.max(invoicesSum - paymentsSum, tx.d - tx.c)));
        if (effectiveOwed <= 0.05 || open.unpaidOnlySum > effectiveOwed + 1) {
          invoiceStatusMismatchCount++;
          if (!summaryOnly) {
            invoiceStatusMismatches.push({
              partyType: "customer",
              partyId: c.id,
              name: (c as { CompanyName?: string }).CompanyName ?? "",
              ledgerOwed: effectiveOwed,
              openCount: open.openCount,
              openSum: open.openSum,
              unpaidOnlySum: open.unpaidOnlySum,
            });
          }
        }
      }
    }

    // Detect likely duplicate payments within last 12 months
    const possibleDuplicates: Array<{
      partyType: "vendor" | "customer";
      partyName: string;
      amount: number;
      reason: "same_amount_and_date" | "overlapping_reference";
      a: { id: number; date: string; reference: string | null; invoice: string | null };
      b: { id: number; date: string; reference: string | null; invoice: string | null };
    }> = [];
    let duplicatePaymentCount = 0;

    const byParty = new Map<string, typeof recentPayments>();
    for (const p of recentPayments) {
      const partyType = p.transactionType === "EXPENSE" && p.toVendorId ? "vendor" : p.transactionType === "INCOME" && p.fromCustomerId ? "customer" : null;
      if (!partyType) continue;
      const key = `${partyType}:${partyType === "vendor" ? p.toVendorId : p.fromCustomerId}`;
      const list = byParty.get(key) ?? [];
      list.push(p);
      byParty.set(key, list);
    }

    outer: for (const [key, list] of byParty.entries()) {
      const partyType = key.startsWith("vendor:") ? "vendor" : "customer";
      for (let i = 0; i < list.length; i++) {
        for (let j = i + 1; j < list.length; j++) {
          const a = list[i];
          const b = list[j];
          const amtA = money(a.amount);
          const amtB = money(b.amount);
          const dayDiff = Math.abs(b.date.getTime() - a.date.getTime()) / DAY_MS;
          const overlap = referencesOverlap(a.reference, b.reference);
          const sameAmtDay = Math.abs(amtA - amtB) <= 0.01 && dayDiff <= 2;
          if (!overlap && !sameAmtDay) {
            if (dayDiff > 180) break;
            continue;
          }
          if (duplicatePaymentCount < DUPLICATE_PAYMENTS_CAP) {
            duplicatePaymentCount++;
            if (!summaryOnly) {
              possibleDuplicates.push({
                partyType,
                partyName:
                  (partyType === "vendor"
                    ? (a as { toVendor?: string | null }).toVendor
                    : (a as { fromCustomer?: string | null }).fromCustomer) || "-",
                amount: round2(amtA),
                reason: overlap ? "overlapping_reference" : "same_amount_and_date",
                a: { id: a.id, date: a.date.toISOString().slice(0, 10), reference: a.reference, invoice: a.invoice },
                b: { id: b.id, date: b.date.toISOString().slice(0, 10), reference: b.reference, invoice: b.invoice },
              });
            }
          }
          if (duplicatePaymentCount >= DUPLICATE_PAYMENTS_CAP) break outer;
        }
      }
    }

    const counts: HealthSummary = {
      pendingCosCount,
      inflatedCosCount,
      partyDriftCount,
      invoiceStatusMismatchCount,
      unbalancedJeCount,
      duplicatePaymentCount,
      totalActionable:
        pendingCosCount +
        partyDriftCount +
        invoiceStatusMismatchCount +
        unbalancedJeCount +
        duplicatePaymentCount,
      lockDate,
    };

    pruneExpiredCache(Date.now());
    summaryCache.set(orgId, { data: counts, expiresAt: Date.now() + SUMMARY_CACHE_TTL_MS });

    if (summaryOnly) return { counts, detail: null };

    const pendingCosShipments = (
      pendingCosResult as Array<{
        id: number;
        invoiceNumber: string | null;
        trackingId: string | null;
        vendor: string | null;
        recipientName: string;
        destination: string;
        weight: number;
        totalWeight: number;
        totalCost: unknown;
        cos: unknown;
        shipmentDate: Date;
        invoices: Array<{ invoiceNumber: string }>;
      }>
    ).map((s) => ({
      id: s.id,
      invoiceNumber: s.invoiceNumber,
      vendorInvoiceNumber: s.invoices[0]?.invoiceNumber ?? null,
      trackingId: s.trackingId,
      vendor: s.vendor,
      recipientName: s.recipientName,
      destination: s.destination,
      weight: Number(s.totalWeight || s.weight) || 0,
      totalCost: round2(money(s.totalCost)),
      cos: round2(money(s.cos)),
      shipmentDate: s.shipmentDate.toISOString(),
    }));

    const inflatedCosShipments = (
      inflatedCosResult as Array<{
        id: number;
        invoiceNumber: string | null;
        trackingId: string | null;
        vendor: string | null;
        recipientName: string;
        cos: unknown;
        totalCost: unknown;
        shipmentDate: Date;
      }>
    ).map((s) => ({
      id: s.id,
      invoiceNumber: s.invoiceNumber,
      trackingId: s.trackingId,
      vendor: s.vendor,
      recipientName: s.recipientName,
      cos: round2(money(s.cos)),
      totalCost: round2(money(s.totalCost)),
      diff: round2(money(s.cos) - money(s.totalCost)),
      shipmentDate: new Date(s.shipmentDate).toISOString(),
    }));

    const unbalancedJournalEntries = (
      unbalancedJeResult as Array<{
        id: number;
        entryNumber: string;
        date: Date;
        reference: string | null;
        totalDebit: unknown;
        totalCredit: unknown;
        description: string;
      }>
    ).map((je) => ({
      id: je.id,
      entryNumber: je.entryNumber,
      date: new Date(je.date).toISOString(),
      reference: je.reference,
      totalDebit: round2(money(je.totalDebit)),
      totalCredit: round2(money(je.totalCredit)),
      diff: round2(money(je.totalDebit) - money(je.totalCredit)),
      description: je.description,
    }));

    return {
      counts,
      detail: {
        ...counts,
        pendingCosShipments,
        inflatedCosShipments,
        partyDrift,
        invoiceStatusMismatches,
        unbalancedJournalEntries,
        possibleDuplicates,
      },
    };
    };

    if (summaryOnly) {
      const promise = computeHealth()
        .then((r) => r.counts)
        .finally(() => {
          if (inflightSummary.get(orgId) === promise) {
            inflightSummary.delete(orgId);
          }
        });
      if (!fresh) {
        inflightSummary.set(orgId, promise);
      }
      return ok(await promise);
    }

    const result = await computeHealth();
    return ok(result.detail ?? result.counts);
  }
);
