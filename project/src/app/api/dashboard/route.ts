import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { createHandler, ok } from "@/lib/api/handler";
import { orgWhere } from "@/lib/core/tenant";
import { money, round2 } from "@/lib/core/format";
import { resolveCountryName } from "@/lib/core/geo";
import { computeMonthlyPartyNetsUsingVoucherDates } from "@/lib/accounts/dashboardVoucherBalances";
import { reportError } from "@/lib/logger";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;
const STATUS_COLORS: Record<string, string> = {
  Delivered: "#10B981",
  "In Transit": "#3B82F6",
  Pending: "#F59E0B",
  Failed: "#EF4444",
};

const DASHBOARD_CACHE_TTL_MS = 30_000;
const dashboardCache = new Map<number, { data: Record<string, unknown>; expiresAt: number }>();

const round1 = (n: number) => Math.round(n * 10) / 10;

const pctMom = (current: number, previous: number): number =>
  previous === 0 ? (current > 0 ? 100 : 0) : round1(((current - previous) / previous) * 100);

type DateRange = { start: Date; end: Date };

/**
 * Computes gross invoice sums for multiple arbitrary [start, end) ranges in a
 * single MySQL query while preserving exact JS timezone boundaries and
 * matching invoicePeriodWhere semantics (shipmentDate if shipment exists, else invoiceDate).
 */
async function sumInvoicesByPeriods(
  organizationId: number,
  partyField: "customerId" | "vendorId",
  periods: DateRange[]
): Promise<number[]> {
  if (periods.length === 0) return [];

  const unique: DateRange[] = [];
  const keyToIdx = new Map<string, number>();
  const periodMap = periods.map((p) => {
    const key = `${p.start.getTime()}:${p.end.getTime()}`;
    let idx = keyToIdx.get(key);
    if (idx === undefined) {
      idx = unique.length;
      keyToIdx.set(key, idx);
      unique.push(p);
    }
    return idx;
  });

  const minStart = unique.reduce((a, b) => (a.start < b.start ? a : b)).start;
  const maxEnd = unique.reduce((a, b) => (a.end > b.end ? a : b)).end;
  const col = partyField === "vendorId" ? Prisma.raw("i.vendorId") : Prisma.raw("i.customerId");

  const selectCols = unique.map(
    (p, i) =>
      Prisma.sql`COALESCE(SUM(CASE WHEN (i.shipmentId IS NOT NULL AND s.shipmentDate >= ${p.start} AND s.shipmentDate < ${p.end}) OR (i.shipmentId IS NULL AND i.invoiceDate >= ${p.start} AND i.invoiceDate < ${p.end}) THEN i.totalAmount ELSE 0 END), 0) AS ${Prisma.raw(`p${i}`)}`
  );

  const rows = await prisma.$queryRaw<Array<Record<string, unknown>>>(Prisma.sql`
    SELECT ${Prisma.join(selectCols, ", ")}
    FROM Invoice i
    LEFT JOIN Shipment s ON s.id = i.shipmentId AND s.organizationId = ${organizationId}
    WHERE i.organizationId = ${organizationId}
      AND ${col} IS NOT NULL
      AND i.status <> 'Cancelled'
      AND (
        (i.shipmentId IS NOT NULL AND s.shipmentDate >= ${minStart} AND s.shipmentDate < ${maxEnd})
        OR (i.shipmentId IS NULL AND i.invoiceDate >= ${minStart} AND i.invoiceDate < ${maxEnd})
      )
  `);

  const row = rows[0] ?? {};
  const uniqueTotals = unique.map((_, i) => money(row[`p${i}`]));
  return periodMap.map((idx) => uniqueTotals[idx] ?? 0);
}

/** Counts shipments across multiple [start, end) ranges in a single MySQL query. */
async function countShipmentsByPeriods(organizationId: number, periods: DateRange[]): Promise<number[]> {
  if (periods.length === 0) return [];
  const minStart = periods.reduce((a, b) => (a.start < b.start ? a : b)).start;
  const maxEnd = periods.reduce((a, b) => (a.end > b.end ? a : b)).end;

  const selectCols = periods.map(
    (p, i) =>
      Prisma.sql`COALESCE(SUM(CASE WHEN shipmentDate >= ${p.start} AND shipmentDate < ${p.end} THEN 1 ELSE 0 END), 0) AS ${Prisma.raw(`c${i}`)}`
  );

  const rows = await prisma.$queryRaw<Array<Record<string, unknown>>>(Prisma.sql`
    SELECT ${Prisma.join(selectCols, ", ")}
    FROM Shipment
    WHERE organizationId = ${organizationId}
      AND shipmentDate >= ${minStart}
      AND shipmentDate < ${maxEnd}
  `);

  const row = rows[0] ?? {};
  return periods.map((_, i) => Number(row[`c${i}`]) || 0);
}

/**
 * Gross customer invoices in previous and current month minus linked INCOME
 * payments/allocations, floored at 0 — fetched in one shared batch instead of
 * two separate multi-query passes.
 */
async function netCustomerInvoicedReceivablesForTwoMonths(
  organizationId: number,
  prevStart: Date,
  prevEnd: Date,
  curStart: Date,
  curEnd: Date
): Promise<{ current: number; previous: number }> {
  const invoices = await prisma.invoice.findMany({
    where: {
      organizationId,
      customerId: { not: null },
      status: { not: "Cancelled" },
      OR: [
        { shipment: { shipmentDate: { gte: prevStart, lt: curEnd } } },
        { shipment: null, invoiceDate: { gte: prevStart, lt: curEnd } },
      ],
    },
    select: {
      id: true,
      invoiceNumber: true,
      totalAmount: true,
      status: true,
      invoiceDate: true,
      shipment: { select: { shipmentDate: true } },
    },
  });
  if (invoices.length === 0) return { current: 0, previous: 0 };

  const openInvoices = invoices.filter((inv) => inv.status !== "Paid" && inv.invoiceNumber);
  const paidByInvoice = new Map<string, number>();

  if (openInvoices.length > 0) {
    const openNumbers = Array.from(new Set(openInvoices.map((inv) => inv.invoiceNumber as string)));
    const openIds = openInvoices.map((inv) => inv.id);
    const [directPayments, allocSums] = await Promise.all([
      prisma.payment.findMany({
        where: { organizationId, transactionType: "INCOME", fromCustomerId: { not: null }, invoice: { in: openNumbers } },
        select: { invoice: true, amount: true, allocations: { select: { invoiceId: true, amount: true } } },
      }),
      prisma.paymentAllocation.groupBy({
        by: ["invoiceId"],
        where: { organizationId, invoiceId: { in: openIds } },
        _sum: { amount: true },
      }),
    ]);

    const idToNumber = new Map(openInvoices.map((i) => [i.id, i.invoiceNumber as string]));
    const numberToId = new Map(openInvoices.map((i) => [i.invoiceNumber as string, i.id]));

    for (const row of allocSums) {
      const invNum = idToNumber.get(row.invoiceId);
      if (invNum) paidByInvoice.set(invNum, (paidByInvoice.get(invNum) || 0) + money(row._sum.amount));
    }
    for (const row of directPayments) {
      if (!row.invoice) continue;
      const invId = numberToId.get(row.invoice);
      if (invId == null) continue;
      const allocs = row.allocations ?? [];
      if (allocs.some((a) => a.invoiceId === invId)) continue;
      const unallocated = Math.max(0, round2(money(row.amount) - allocs.reduce((s, a) => s + money(a.amount), 0)));
      if (unallocated > 0) paidByInvoice.set(row.invoice, (paidByInvoice.get(row.invoice) || 0) + unallocated);
    }
  }

  let current = 0;
  let previous = 0;
  const curStartMs = curStart.getTime();
  const curEndMs = curEnd.getTime();
  const prevStartMs = prevStart.getTime();
  const prevEndMs = prevEnd.getTime();

  for (const inv of invoices) {
    if (inv.status === "Paid") continue;
    const paid = inv.invoiceNumber ? paidByInvoice.get(inv.invoiceNumber) || 0 : 0;
    const remaining = Math.max(0, round2(money(inv.totalAmount) - paid));
    if (remaining <= 0.009) continue;
    const effMs = (inv.shipment ? inv.shipment.shipmentDate : inv.invoiceDate).getTime();
    if (effMs >= curStartMs && effMs < curEndMs) current += remaining;
    else if (effMs >= prevStartMs && effMs < prevEndMs) previous += remaining;
  }

  return { current: round2(current), previous: round2(previous) };
}

function indexPartyLocations(rows: Array<{ CompanyName: string | null; PersonName: string | null; City: string | null; Country: string | null }>) {
  const map = new Map<string, { city: string; country: string }>();
  for (const r of rows) {
    const info = { city: r.City?.trim() || "", country: resolveCountryName(r.Country) };
    if (r.CompanyName) map.set(r.CompanyName.toLowerCase(), info);
    if (r.PersonName) map.set(r.PersonName.toLowerCase(), info);
  }
  return map;
}

export const GET = createHandler(
  { permission: "view_dashboard", errorMessage: "Failed to generate dashboard data" },
  async ({ session, searchParams }) => {
    try {
      const orgId = session.organizationId;
      const fresh = searchParams.get("fresh") === "true";
      const nowMs = Date.now();

      if (!fresh) {
        const cached = dashboardCache.get(orgId);
        if (cached && cached.expiresAt > nowMs) {
          return ok(cached.data);
        }
      }

      const org = (extra: Record<string, unknown> = {}) => orgWhere(session, extra);

      const now = new Date(nowMs);
      const y = now.getFullYear();
      const m = now.getMonth();
      const curMonthStart = new Date(y, m, 1);
      const curMonthEnd = new Date(y, m + 1, 1);
      const prevMonthStart = new Date(y, m - 1, 1);
      const prevMonthEnd = new Date(y, m, 1);

      const yUtc = now.getUTCFullYear();
      const mUtc = now.getUTCMonth();
      const utcMonthSlices = Array.from({ length: 12 }, (_, idx) => {
        const mi = mUtc - (11 - idx);
        return { targetDate: new Date(Date.UTC(yUtc, mi, 1)), endExclusive: new Date(Date.UTC(yUtc, mi + 1, 1)) };
      });

      const earningsPeriods: DateRange[] = MONTHS.map((_, monthIdx) => ({
        start: new Date(y, monthIdx, 1),
        end: new Date(y, monthIdx + 1, 1),
      }));
      const rollingTargets = Array.from({ length: 12 }, (_, idx) => new Date(y, m - (11 - idx), 1));
      const rollingPeriods: DateRange[] = rollingTargets.map((target) => ({
        start: new Date(target.getFullYear(), target.getMonth(), 1),
        end: new Date(target.getFullYear(), target.getMonth() + 1, 1),
      }));

      const [
        currentOrg,
        userCountsRows,
        customerCountsRows,
        totalRevenueAgg,
        recentShipments,
        recentPayments,
        shipmentStatuses,
        destAgg,
        invoiceStatsByCustomer,
        receivableRows,
        deliveredAvgRows,
        accountsReceivableAgg,
        accountsPayableAgg,
        monthReceivables,
        combinedInvoiceTotals,
        rollingShipmentCounts,
        voucherMonthNets,
      ] = await Promise.all([
        prisma.organization.findUnique({ where: { id: orgId }, select: { currency: true } }),
        prisma.$queryRaw<Array<{ totalUsers: bigint | number; activeStatusUsers: bigint | number }>>`
          SELECT
            COUNT(*) AS totalUsers,
            COALESCE(SUM(CASE WHEN status = 'ACTIVE' THEN 1 ELSE 0 END), 0) AS activeStatusUsers
          FROM User
        `,
        prisma.$queryRaw<
          Array<{
            totalCustomers: bigint | number;
            activeCustomers: bigint | number;
            inactiveCustomers: bigint | number;
            currentMonthCustomers: bigint | number;
            previousMonthCustomers: bigint | number;
          }>
        >`
          SELECT
            COUNT(*) AS totalCustomers,
            COALESCE(SUM(CASE WHEN ActiveStatus = 'Active' THEN 1 ELSE 0 END), 0) AS activeCustomers,
            COALESCE(SUM(CASE WHEN ActiveStatus = 'Inactive' THEN 1 ELSE 0 END), 0) AS inactiveCustomers,
            COALESCE(SUM(CASE WHEN createdAt >= ${curMonthStart} AND createdAt < ${curMonthEnd} THEN 1 ELSE 0 END), 0) AS currentMonthCustomers,
            COALESCE(SUM(CASE WHEN createdAt >= ${prevMonthStart} AND createdAt < ${prevMonthEnd} THEN 1 ELSE 0 END), 0) AS previousMonthCustomers
          FROM Customers
          WHERE organizationId = ${orgId}
        `,
        prisma.invoice.aggregate({ where: org({ customerId: { not: null }, status: { not: "Cancelled" } }), _sum: { totalAmount: true } }),
        prisma.shipment.findMany({
          where: org(),
          take: 10,
          orderBy: { shipmentDate: "desc" },
          select: {
            id: true, trackingId: true, invoiceNumber: true, senderName: true, recipientName: true,
            destination: true, totalCost: true, deliveryStatus: true, invoiceStatus: true,
            shippingMode: true, packaging: true, amount: true, totalWeight: true, weight: true,
            length: true, width: true, height: true, calculatedValues: true, deliveryTime: true,
            shipmentDate: true, createdAt: true, serviceMode: true,
          },
        }),
        prisma.payment.findMany({
          where: org(),
          take: 10,
          orderBy: { date: "desc" },
          select: {
            id: true, transactionType: true, amount: true, description: true, reference: true,
            invoice: true, date: true, category: true, mode: true, fromCustomer: true, toVendor: true,
          },
        }),
        prisma.shipment.groupBy({ by: ["deliveryStatus"], where: org(), _count: { id: true } }),
        prisma.$queryRaw<Array<{ destination: string; revenue: unknown; shipments: bigint | number }>>`
          SELECT s.destination AS destination,
                 COALESCE(SUM(inv.inv_total), 0) AS revenue,
                 COUNT(*) AS shipments
          FROM Shipment s
          LEFT JOIN (
            SELECT shipmentId, SUM(totalAmount) AS inv_total
            FROM Invoice
            WHERE organizationId = ${orgId}
              AND customerId IS NOT NULL
              AND status <> 'Cancelled'
              AND shipmentId IS NOT NULL
            GROUP BY shipmentId
          ) inv ON inv.shipmentId = s.id
          WHERE s.organizationId = ${orgId}
            AND s.destination IS NOT NULL
            AND TRIM(s.destination) <> ''
          GROUP BY s.destination
        `,
        prisma.invoice.groupBy({
          by: ["customerId"],
          where: org({ customerId: { not: null }, status: { not: "Cancelled" } }),
          _count: { id: true },
          _sum: { totalAmount: true },
        }),
        prisma.customers.findMany({
          where: org({ currentBalance: { lt: 0 } }),
          orderBy: { currentBalance: "asc" },
          take: 25,
          select: { id: true, CompanyName: true, currentBalance: true },
        }),
        prisma.$queryRaw<Array<{ cnt: bigint | number; totalDays: unknown }>>`
          SELECT
            COUNT(*) AS cnt,
            COALESCE(SUM(GREATEST(0, CEIL(TIMESTAMPDIFF(MICROSECOND, createdAt, shipmentDate) / 86400000000))), 0) AS totalDays
          FROM (
            SELECT createdAt, shipmentDate
            FROM Shipment
            WHERE organizationId = ${orgId}
              AND deliveryStatus = 'Delivered'
            ORDER BY shipmentDate DESC
            LIMIT 500
          ) d
        `,
        prisma.customers.aggregate({ where: org({ currentBalance: { lt: 0 } }), _sum: { currentBalance: true } }),
        prisma.vendors.aggregate({ where: org({ currentBalance: { gt: 0 } }), _sum: { currentBalance: true } }),
        netCustomerInvoicedReceivablesForTwoMonths(orgId, prevMonthStart, prevMonthEnd, curMonthStart, curMonthEnd),
        sumInvoicesByPeriods(orgId, "customerId", [...earningsPeriods, ...rollingPeriods]),
        countShipmentsByPeriods(orgId, rollingPeriods),
        computeMonthlyPartyNetsUsingVoucherDates(prisma, orgId, utcMonthSlices.map((s) => s.endExclusive)),
      ]);

      const userCounts = userCountsRows[0] ?? { totalUsers: 0, activeStatusUsers: 0 };
      const totalUsers = Number(userCounts.totalUsers) || 0;
      const activeStatusUsers = Number(userCounts.activeStatusUsers) || 0;

      const custCounts = customerCountsRows[0] ?? {
        totalCustomers: 0,
        activeCustomers: 0,
        inactiveCustomers: 0,
        currentMonthCustomers: 0,
        previousMonthCustomers: 0,
      };
      const totalCustomers = Number(custCounts.totalCustomers) || 0;
      const activeCustomers = Number(custCounts.activeCustomers) || 0;
      const inactiveCustomers = Number(custCounts.inactiveCustomers) || 0;
      const currentMonthCustomers = Number(custCounts.currentMonthCustomers) || 0;
      const previousMonthCustomers = Number(custCounts.previousMonthCustomers) || 0;

      const totalShipments = shipmentStatuses.reduce((sum, s) => sum + s._count.id, 0);
      const totalDelivered = shipmentStatuses.find((s) => s.deliveryStatus === "Delivered")?._count.id ?? 0;
      const failedShipments = shipmentStatuses.find((s) => s.deliveryStatus === "Failed")?._count.id ?? 0;

      const currentMonthReceivableAmount = monthReceivables.current;
      const previousMonthReceivableAmount = monthReceivables.previous;

      const monthlyEarnings = MONTHS.map((month, idx) => ({
        month,
        earnings: combinedInvoiceTotals[idx] ?? 0,
      }));
      const monthlyShipments = rollingTargets.map((target, idx) => ({
        month: `${MONTHS[target.getMonth()]} ${String(target.getFullYear()).slice(-2)}`,
        shipments: rollingShipmentCounts[idx] ?? 0,
        revenue: combinedInvoiceTotals[MONTHS.length + idx] ?? 0,
      }));

      // Secondary batch: enrich recent shipments & top 25 customers in parallel
      const recentSenders = [...new Set(recentShipments.map((s) => s.senderName).filter(Boolean))];
      const recentRecipients = [...new Set(recentShipments.map((s) => s.recipientName).filter(Boolean))];
      const recentInvNums = recentShipments.map((s) => s.invoiceNumber).filter((n): n is string => Boolean(n));

      const rankedStats = invoiceStatsByCustomer
        .filter((row): row is typeof row & { customerId: number } => row.customerId != null)
        .sort((a, b) => b._count.id - a._count.id);
      const topStats = rankedStats.slice(0, 25);
      const topIds = topStats.map((r) => r.customerId);
      const destMapIds = topIds.slice(0, 8);

      const [matchedCustomers, matchedRecipients, recentInvoices, topCustomerRows, destMapGroups, lastShipRows, lastPayRows] =
        await Promise.all([
          recentSenders.length
            ? prisma.customers.findMany({
                where: org({ OR: [{ CompanyName: { in: recentSenders } }, { PersonName: { in: recentSenders } }] }),
                select: { CompanyName: true, PersonName: true, City: true, Country: true },
              })
            : Promise.resolve([]),
          recentRecipients.length
            ? prisma.recipients.findMany({
                where: org({ OR: [{ CompanyName: { in: recentRecipients } }, { PersonName: { in: recentRecipients } }] }),
                select: { CompanyName: true, PersonName: true, City: true, Country: true },
              })
            : Promise.resolve([]),
          recentInvNums.length
            ? prisma.invoice.findMany({ where: org({ invoiceNumber: { in: recentInvNums } }), select: { invoiceNumber: true, status: true } })
            : Promise.resolve([]),
          topIds.length
            ? prisma.customers.findMany({ where: org({ id: { in: topIds } }), select: { id: true, CompanyName: true, currentBalance: true } })
            : Promise.resolve([]),
          destMapIds.length
            ? prisma.invoice.groupBy({
                by: ["customerId", "destination"],
                where: org({ customerId: { in: destMapIds }, status: { not: "Cancelled" } }),
                _count: { id: true },
              })
            : Promise.resolve([]),
          topIds.length
            ? prisma.invoice.findMany({
                where: org({ customerId: { in: topIds }, status: { not: "Cancelled" }, shipmentId: { not: null } }),
                select: { customerId: true, shipment: { select: { shipmentDate: true } } },
                orderBy: { createdAt: "desc" },
                take: 250,
              })
            : Promise.resolve([]),
          topIds.length
            ? prisma.payment.findMany({
                where: org({ transactionType: "INCOME", fromCustomerId: { in: topIds } }),
                select: { fromCustomerId: true, amount: true, date: true },
                orderBy: [{ fromCustomerId: "asc" }, { date: "desc" }, { id: "desc" }],
                distinct: ["fromCustomerId"],
              })
            : Promise.resolve([]),
        ]);

      const senderLoc = indexPartyLocations(matchedCustomers);
      const recipLoc = indexPartyLocations(matchedRecipients);
      const invStatusMap = new Map(recentInvoices.map((i) => [i.invoiceNumber, i.status]));

      const transformedRecentShipments = recentShipments.map((s) => {
        const destCountry = s.destination ? resolveCountryName(s.destination) : "N/A";
        const oLoc = senderLoc.get((s.senderName || "").toLowerCase());
        const dLoc = recipLoc.get((s.recipientName || "").toLowerCase());
        return {
          id: s.id,
          trackingId: s.trackingId,
          invoiceNumber: s.invoiceNumber,
          senderName: s.senderName,
          recipientName: s.recipientName,
          destination: destCountry,
          originCity: oLoc?.city || "",
          originCountry: oLoc?.country || "",
          destinationCity: dLoc?.city || "",
          destinationCountry: dLoc?.country || destCountry,
          totalCost: money(s.totalCost),
          status: s.deliveryStatus || "Pending",
          invoiceStatus: (s.invoiceNumber && invStatusMap.get(s.invoiceNumber)) || s.invoiceStatus || "Unpaid",
          shippingMode: s.shippingMode || null,
          packaging: s.packaging || "",
          amount: s.amount || 1,
          totalWeight: s.totalWeight || s.weight || 0,
          length: s.length || 0,
          width: s.width || 0,
          height: s.height || 0,
          calculatedValues: s.calculatedValues || null,
          deliveryTime: s.deliveryTime || null,
          shipmentDate: s.shipmentDate || s.createdAt,
          createdAt: s.createdAt.toISOString(),
          serviceMode: s.serviceMode,
        };
      });

      const transformedPayments = recentPayments.map((p) => {
        const isInc = p.transactionType === "INCOME";
        const isExp = p.transactionType === "EXPENSE";
        return {
          id: p.id,
          type: p.transactionType,
          amount: money(p.amount),
          description: p.description || p.category || "Payment",
          reference: p.reference || "N/A",
          invoice: p.invoice || "N/A",
          previousBalance: 0,
          newBalance: 0,
          partyName: isInc ? p.fromCustomer || "Customer" : isExp ? p.toVendor || "Vendor" : `${p.fromCustomer || "N/A"} → ${p.toVendor || "N/A"}`,
          partyType: isInc ? "Customer" : isExp ? "Vendor" : "Transfer",
          paymentMode: p.mode || "N/A",
          category: p.category,
          createdAt: p.date.toISOString(),
        };
      });

      const shipmentStatusDistribution = shipmentStatuses.map((s) => {
        const status = s.deliveryStatus || "Pending";
        return { status, count: s._count.id, color: STATUS_COLORS[status] ?? "#6B7280" };
      });

      const destCounts = destAgg.map((r) => ({ destination: r.destination, revenue: money(r.revenue), shipments: Number(r.shipments) || 0 }));
      const revenueByDestination = [...destCounts].sort((a, b) => b.revenue - a.revenue);
      const topDestinations = [...destCounts].sort((a, b) => b.shipments - a.shipments).slice(0, 5);

      const customerById = new Map(topCustomerRows.map((c) => [c.id, c]));
      const lastShipByCust = new Map<number, Date>();
      for (const r of lastShipRows) {
        if (r.customerId != null && r.shipment?.shipmentDate) {
          const prev = lastShipByCust.get(r.customerId);
          if (!prev || r.shipment.shipmentDate > prev) lastShipByCust.set(r.customerId, r.shipment.shipmentDate);
        }
      }
      const lastPayByCust = new Map(
        lastPayRows.filter((r) => r.fromCustomerId != null && r.date).map((r) => [r.fromCustomerId!, { amount: money(r.amount), date: r.date }])
      );

      const topCustomers = topStats.flatMap((stat) => {
        const c = customerById.get(stat.customerId);
        if (!c) return [];
        const shipments = stat._count.id;
        const totalSpent = money(stat._sum.totalAmount);
        const last = lastShipByCust.get(stat.customerId);
        const pay = lastPayByCust.get(stat.customerId);
        return [{
          customer: c.CompanyName,
          shipments,
          totalSpent,
          avgOrderValue: shipments > 0 ? totalSpent / shipments : 0,
          currentBalance: money(c.currentBalance),
          lastShipmentDate: last ? last.toISOString() : null,
          lastPaymentAmount: pay ? pay.amount : null,
          lastPaymentDate: pay ? pay.date.toISOString() : null,
        }];
      });

      const destByCust = new Map<number, Array<{ destination: string; count: number }>>();
      for (const g of destMapGroups) {
        if (g.customerId == null) continue;
        const list = destByCust.get(g.customerId) ?? [];
        list.push({ destination: g.destination, count: g._count.id });
        destByCust.set(g.customerId, list);
      }
      const customerDestinationMap = destMapIds.flatMap((id) => {
        const c = customerById.get(id);
        const entries = destByCust.get(id);
        if (!c || !entries || entries.length === 0) return [];
        let topDest = entries[0];
        let totalCount = 0;
        for (const e of entries) {
          totalCount += e.count;
          if (e.count > topDest.count) topDest = e;
        }
        return [{
          customer: c.CompanyName,
          destination: topDest.destination || "Unknown",
          shipments: totalCount,
        }];
      });

      const statByCustId = new Map(rankedStats.map((r) => [r.customerId, { count: r._count.id, spent: money(r._sum.totalAmount) }]));
      const receivableCustomers = receivableRows.map((c) => {
        const st = statByCustId.get(c.id);
        const shipments = st?.count || 0;
        const totalSpent = st?.spent || 0;
        return {
          customer: c.CompanyName,
          shipments,
          totalSpent,
          avgOrderValue: shipments > 0 ? totalSpent / shipments : 0,
          currentBalance: money(c.currentBalance),
          lastShipmentDate: null as string | null,
        };
      });

      const deliveryRate = totalShipments > 0 ? (totalDelivered / totalShipments) * 100 : 0;
      const delCnt = Number(deliveredAvgRows[0]?.cnt ?? 0);
      const delDays = Number(deliveredAvgRows[0]?.totalDays ?? 0);
      const avgDeliveryTime = delCnt > 0 && delDays > 0 ? round1(delDays / delCnt) : 0;
      const successRate = totalShipments > 0 ? ((totalShipments - failedShipments) / totalShipments) * 100 : -1;
      const customerSatisfaction =
        successRate < 0 ? 0 : successRate >= 90 ? 5.0 : successRate >= 80 ? 4.5 : successRate >= 70 ? 4.0 : successRate >= 60 ? 3.5 : successRate >= 50 ? 3.0 : 2.5;

      // Current & previous month metrics match monthlyShipments[11] and monthlyShipments[10]
      const currentMonthTotal = monthlyShipments[11]?.revenue ?? 0;
      const previousMonthTotal = monthlyShipments[10]?.revenue ?? 0;
      const currentMonthShipments = monthlyShipments[11]?.shipments ?? 0;
      const previousMonthShipments = monthlyShipments[10]?.shipments ?? 0;

      const revenueGrowth = previousMonthTotal > 0 ? ((currentMonthTotal - previousMonthTotal) / previousMonthTotal) * 100 : 0;
      const shipmentGrowth = previousMonthShipments > 0 ? ((currentMonthShipments - previousMonthShipments) / previousMonthShipments) * 100 : 0;
      const customerGrowth = previousMonthCustomers > 0 ? ((currentMonthCustomers - previousMonthCustomers) / previousMonthCustomers) * 100 : 0;

      const monthlyAccountsData = utcMonthSlices.map(({ targetDate }, i) => {
        const net = voucherMonthNets[i];
        return {
          month: `${MONTHS[targetDate.getUTCMonth()]} ${String(targetDate.getUTCFullYear()).slice(-2)}`,
          receivable: money(net?.receivableGross),
          payable: money(net?.payableGross),
        };
      });

      if (monthlyAccountsData.every((d) => d.receivable === 0 && d.payable === 0)) {
        const utcPeriods = utcMonthSlices.map(({ targetDate, endExclusive }) => ({ start: targetDate, end: endExclusive }));
        const [recFallback, payFallback] = await Promise.all([
          sumInvoicesByPeriods(orgId, "customerId", utcPeriods),
          sumInvoicesByPeriods(orgId, "vendorId", utcPeriods),
        ]);
        for (let i = 0; i < monthlyAccountsData.length; i++) {
          monthlyAccountsData[i].receivable = recFallback[i] ?? 0;
          monthlyAccountsData[i].payable = payFallback[i] ?? 0;
        }
      }

      const payload = {
        currency: currentOrg?.currency || "PKR",
        totalShipments: totalShipments || 0,
        totalUsers: (activeStatusUsers > 0 ? activeStatusUsers : totalUsers) || 0,
        totalCustomers: totalCustomers || 0,
        activeCustomers: activeCustomers || 0,
        inactiveCustomers: inactiveCustomers || 0,
        totalRevenue: money(totalRevenueAgg._sum.totalAmount) || 0,
        newOrders: currentMonthShipments || 0,
        monthlyEarnings,
        recentShipments: transformedRecentShipments,
        recentPayments: transformedPayments,
        shipmentStatusDistribution: shipmentStatusDistribution.length ? shipmentStatusDistribution : [{ status: "Pending", count: 0, color: "#F59E0B" }],
        revenueByDestination: revenueByDestination.length ? revenueByDestination : [{ destination: "No Data", revenue: 0, shipments: 0 }],
        monthlyShipments,
        topDestinations: topDestinations.length ? topDestinations : [{ destination: "No Data", shipments: 0, revenue: 0 }],
        customerDestinationMap: customerDestinationMap.length ? customerDestinationMap : [{ customer: "No Data", destination: "No Data", shipments: 0 }],
        topCustomers: topCustomers.length ? topCustomers : [{ customer: "No Data", shipments: 0, totalSpent: 0, avgOrderValue: 0 }],
        performanceMetrics: {
          deliveryRate: round1(deliveryRate) || 0,
          avgDeliveryTime: avgDeliveryTime || 0,
          customerSatisfaction: customerSatisfaction || 0,
          revenueGrowth: round1(revenueGrowth) || 0,
        },
        growthMetrics: {
          shipmentGrowth: round1(shipmentGrowth) || 0,
          customerGrowth: round1(customerGrowth) || 0,
        },
        percentageChanges: {
          shipmentPercentageChange: pctMom(currentMonthShipments, previousMonthShipments) || 0,
          customerPercentageChange: pctMom(currentMonthCustomers, previousMonthCustomers) || 0,
          revenuePercentageChange: pctMom(currentMonthTotal, previousMonthTotal) || 0,
          receivablePercentageChange: pctMom(currentMonthReceivableAmount, previousMonthReceivableAmount) || 0,
        },
        accountsData: {
          accountsReceivable: Math.abs(money(accountsReceivableAgg._sum.currentBalance)),
          accountsPayable: money(accountsPayableAgg._sum.currentBalance),
          receivableCustomers,
          monthlyAccountsData,
        },
        currentMonthData: {
          revenue: currentMonthTotal || 0,
          shipments: currentMonthShipments || 0,
          accountsReceivable: currentMonthReceivableAmount || 0,
          customers: currentMonthCustomers || 0,
        },
      };

      if (dashboardCache.size > 100) {
        const t = Date.now();
        for (const [k, v] of dashboardCache) {
          if (v.expiresAt <= t) dashboardCache.delete(k);
        }
      }
      dashboardCache.set(orgId, { data: payload, expiresAt: Date.now() + DASHBOARD_CACHE_TTL_MS });

      return ok(payload);
    } catch (error) {
      await reportError(error, { route: "/api/dashboard" });
      throw error;
    }
  }
);
