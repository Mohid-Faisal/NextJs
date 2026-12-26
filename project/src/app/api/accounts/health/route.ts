import { prisma } from "@/lib/prisma";
import { createHandler, ok } from "@/lib/api/handler";
import { orgWhere } from "@/lib/core/tenant";
import { money, round2 } from "@/lib/core/format";
import { getAccountingLockDate, referencesOverlap } from "@/lib/accounts/accountingGuards";

const DAY_MS = 24 * 60 * 60 * 1000;

export const GET = createHandler(
  { permission: "view_revenue", errorMessage: "Failed to run accounting health check" },
  async ({ session, searchParams }) => {
    const summaryOnly = searchParams.get("summary") === "true";
    const orgId = session.organizationId;
    const since18m = new Date(Date.now() - 548 * DAY_MS);
    const since12m = new Date(Date.now() - 365 * DAY_MS);

    const [
      lockDate,
      pendingCosShipments,
      recentShipsForInflated,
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
      allJes,
      recentPayments,
    ] = await Promise.all([
      getAccountingLockDate(orgId),
      prisma.shipment.findMany({
        where: orgWhere(session, {
          OR: [{ cosPending: true }, { invoices: { some: { profile: "Vendor", status: "Pending Cost" } } }],
        }),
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
        take: 250,
      }),
      prisma.shipment.findMany({
        where: orgWhere(session, {
          cosPending: false,
          cos: { gt: 0 },
          totalCost: { gt: 0 },
          shipmentDate: { gte: since18m },
        }),
        select: {
          id: true,
          invoiceNumber: true,
          trackingId: true,
          vendor: true,
          recipientName: true,
          cos: true,
          totalCost: true,
          shipmentDate: true,
        },
        orderBy: { shipmentDate: "desc" },
      }),
      prisma.vendors.findMany({
        where: orgWhere(session),
        select: { id: true, CompanyName: true, currentBalance: true },
      }),
      prisma.customers.findMany({
        where: orgWhere(session),
        select: { id: true, CompanyName: true, currentBalance: true },
      }),
      prisma.vendorTransaction.groupBy({
        by: ["vendorId", "type"],
        where: orgWhere(session),
        _sum: { amount: true },
        _count: { _all: true },
      }),
      prisma.customerTransaction.groupBy({
        by: ["customerId", "type"],
        where: orgWhere(session),
        _sum: { amount: true },
        _count: { _all: true },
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
          status: { in: ["Unpaid", "Partial", "Overdue", "Pending"] },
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
          status: { in: ["Unpaid", "Partial", "Overdue", "Pending"] },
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
      prisma.journalEntry.findMany({
        where: orgWhere(session),
        select: { id: true, entryNumber: true, date: true, reference: true, totalDebit: true, totalCredit: true, description: true },
      }),
      prisma.payment.findMany({
        where: orgWhere(session, { date: { gte: since12m } }),
        select: {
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

    const inflatedCosShipments = recentShipsForInflated
      .filter((s) => money(s.cos) >= money(s.totalCost))
      .map((s) => ({
        id: s.id,
        invoiceNumber: s.invoiceNumber,
        trackingId: s.trackingId,
        vendor: s.vendor,
        recipientName: s.recipientName,
        cos: round2(money(s.cos)),
        totalCost: round2(money(s.totalCost)),
        diff: round2(money(s.cos) - money(s.totalCost)),
        shipmentDate: s.shipmentDate.toISOString(),
      }));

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
        partyDrift.push({
          partyType: "vendor",
          partyId: v.id,
          name: v.CompanyName,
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

      const open = vOpenMap.get(v.id);
      if (open && open.openCount > 0) {
        const effectiveOwed = round2(Math.max(0, Math.max(invoicesSum - paymentsSum, tx.d - tx.c)));
        if (effectiveOwed <= 0.05 || open.unpaidOnlySum > effectiveOwed + 1) {
          invoiceStatusMismatches.push({
            partyType: "vendor",
            partyId: v.id,
            name: v.CompanyName,
            ledgerOwed: effectiveOwed,
            openCount: open.openCount,
            openSum: open.openSum,
            unpaidOnlySum: open.unpaidOnlySum,
          });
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
        partyDrift.push({
          partyType: "customer",
          partyId: c.id,
          name: c.CompanyName,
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

      const open = cOpenMap.get(c.id);
      if (open && open.openCount > 0) {
        const effectiveOwed = round2(Math.max(0, Math.max(invoicesSum - paymentsSum, tx.d - tx.c)));
        if (effectiveOwed <= 0.05 || open.unpaidOnlySum > effectiveOwed + 1) {
          invoiceStatusMismatches.push({
            partyType: "customer",
            partyId: c.id,
            name: c.CompanyName,
            ledgerOwed: effectiveOwed,
            openCount: open.openCount,
            openSum: open.openSum,
            unpaidOnlySum: open.unpaidOnlySum,
          });
        }
      }
    }

    const unbalancedJournalEntries = allJes
      .filter((je) => Math.abs(money(je.totalDebit) - money(je.totalCredit)) > 0.01)
      .map((je) => ({
        id: je.id,
        entryNumber: je.entryNumber,
        date: je.date.toISOString(),
        reference: je.reference,
        totalDebit: round2(money(je.totalDebit)),
        totalCredit: round2(money(je.totalCredit)),
        diff: round2(money(je.totalDebit) - money(je.totalCredit)),
        description: je.description,
      }));

    // Detect likely duplicate payments within last 12 months
    const possibleDuplicates: Array<{
      partyType: "vendor" | "customer";
      partyName: string;
      amount: number;
      reason: "same_amount_and_date" | "overlapping_reference";
      a: { id: number; date: string; reference: string | null; invoice: string | null };
      b: { id: number; date: string; reference: string | null; invoice: string | null };
    }> = [];
    const byParty = new Map<string, typeof recentPayments>();
    for (const p of recentPayments) {
      const partyType = p.transactionType === "EXPENSE" && p.toVendorId ? "vendor" : p.transactionType === "INCOME" && p.fromCustomerId ? "customer" : null;
      if (!partyType) continue;
      const key = `${partyType}:${partyType === "vendor" ? p.toVendorId : p.fromCustomerId}`;
      const list = byParty.get(key) ?? [];
      list.push(p);
      byParty.set(key, list);
    }
    for (const [key, list] of byParty.entries()) {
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
          if (possibleDuplicates.length < 100) {
            possibleDuplicates.push({
              partyType,
              partyName: (partyType === "vendor" ? a.toVendor : a.fromCustomer) || "-",
              amount: round2(amtA),
              reason: overlap ? "overlapping_reference" : "same_amount_and_date",
              a: { id: a.id, date: a.date.toISOString().slice(0, 10), reference: a.reference, invoice: a.invoice },
              b: { id: b.id, date: b.date.toISOString().slice(0, 10), reference: b.reference, invoice: b.invoice },
            });
          }
        }
      }
    }

    const counts = {
      pendingCosCount: pendingCosShipments.length,
      inflatedCosCount: inflatedCosShipments.length,
      partyDriftCount: partyDrift.length,
      invoiceStatusMismatchCount: invoiceStatusMismatches.length,
      unbalancedJeCount: unbalancedJournalEntries.length,
      duplicatePaymentCount: possibleDuplicates.length,
      totalActionable:
        pendingCosShipments.length +
        partyDrift.length +
        invoiceStatusMismatches.length +
        unbalancedJournalEntries.length +
        possibleDuplicates.length,
      lockDate,
    };

    if (summaryOnly) return ok(counts);

    return ok({
      ...counts,
      pendingCosShipments: pendingCosShipments.map((s) => ({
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
      })),
      inflatedCosShipments,
      partyDrift,
      invoiceStatusMismatches,
      unbalancedJournalEntries,
      possibleDuplicates,
    });
  }
);
