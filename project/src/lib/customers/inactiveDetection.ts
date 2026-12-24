import { prisma } from "@/lib/prisma";

export interface InactiveCustomerRecord {
  id: number;
  organizationId: number;
  CompanyName: string;
  PersonName: string;
  Email: string;
  createdAt: Date;
  lastShipmentDate: Date | null;
}

/**
 * Pure helper to determine which active customers older than one year have had
 * NO shipments since `oneYearAgo` (checking both invoice-linked shipments and
 * direct senderName matches within the same organization).
 */
export function evaluateInactiveCustomers(
  candidates: Array<{
    id: number;
    organizationId: number;
    CompanyName: string;
    PersonName: string;
    Email: string;
    createdAt: Date;
    invoices: Array<{
      shipment: { shipmentDate: Date; trackingId: string | null } | null;
    }>;
  }>,
  latestShipmentByOrgAndSender: Map<string, Date>,
  oneYearAgo: Date
): InactiveCustomerRecord[] {
  const cutoff = oneYearAgo.getTime();
  const inactive: InactiveCustomerRecord[] = [];

  for (const customer of candidates) {
    let latestMs = -1;

    for (const inv of customer.invoices) {
      const dt = inv.shipment?.shipmentDate;
      if (dt instanceof Date && !isNaN(dt.getTime())) {
        const ms = dt.getTime();
        if (ms > latestMs) latestMs = ms;
      }
    }

    const companyKey = (customer.CompanyName || "").trim().toLowerCase();
    if (companyKey) {
      const senderDt = latestShipmentByOrgAndSender.get(
        `${customer.organizationId}:${companyKey}`
      );
      if (senderDt instanceof Date && !isNaN(senderDt.getTime())) {
        const ms = senderDt.getTime();
        if (ms > latestMs) latestMs = ms;
      }
    }

    const hasRecentShipment = latestMs >= cutoff;
    if (!hasRecentShipment) {
      inactive.push({
        id: customer.id,
        organizationId: customer.organizationId,
        CompanyName: customer.CompanyName,
        PersonName: customer.PersonName,
        Email: customer.Email,
        createdAt: customer.createdAt,
        lastShipmentDate: latestMs >= 0 ? new Date(latestMs) : null,
      });
    }
  }

  return inactive;
}

/**
 * Shared DB query to find customers that should be marked Inactive.
 * If `organizationId` is provided, strictly scopes to that organization.
 * Checks BOTH `customer.invoices -> shipment` AND `shipment.senderName === CompanyName`
 * within the same organization, comparing against `today - 1 year`.
 */
export async function findInactiveCustomers(options?: {
  organizationId?: number;
  now?: Date;
}): Promise<{ inactiveCustomers: InactiveCustomerRecord[]; oneYearAgo: Date }> {
  const now = options?.now ?? new Date();
  const oneYearAgo = new Date(now);
  oneYearAgo.setFullYear(oneYearAgo.getFullYear() - 1);

  const activeCustomers = await prisma.customers.findMany({
    where: {
      ...(options?.organizationId != null
        ? { organizationId: options.organizationId }
        : {}),
      ActiveStatus: "Active",
      createdAt: { lt: oneYearAgo },
    },
    select: {
      id: true,
      organizationId: true,
      CompanyName: true,
      PersonName: true,
      Email: true,
      createdAt: true,
      invoices: {
        select: {
          shipment: {
            select: { shipmentDate: true, trackingId: true },
          },
        },
        orderBy: { shipment: { shipmentDate: "desc" } },
      },
    },
  });

  if (activeCustomers.length === 0) {
    return { inactiveCustomers: [], oneYearAgo };
  }

  const orgIds = Array.from(new Set(activeCustomers.map((c) => c.organizationId)));
  const companyNames = Array.from(
    new Set(
      activeCustomers
        .map((c) => (c.CompanyName || "").trim())
        .filter((name) => name.length > 0)
    )
  );

  // Batch lookup latest shipmentDate per (organizationId, senderName) in a single GROUP BY
  const senderGroups =
    companyNames.length > 0
      ? await prisma.shipment.groupBy({
          by: ["organizationId", "senderName"],
          where: {
            organizationId: { in: orgIds },
            senderName: { in: companyNames },
          },
          _max: { shipmentDate: true },
        })
      : [];

  const latestShipmentByOrgAndSender = new Map<string, Date>();
  for (const row of senderGroups) {
    const dt = row._max.shipmentDate;
    const senderKey = (row.senderName || "").trim().toLowerCase();
    if (!senderKey || !dt) continue;
    const mapKey = `${row.organizationId}:${senderKey}`;
    const existing = latestShipmentByOrgAndSender.get(mapKey);
    if (!existing || dt.getTime() > existing.getTime()) {
      latestShipmentByOrgAndSender.set(mapKey, dt);
    }
  }

  const inactiveCustomers = evaluateInactiveCustomers(
    activeCustomers,
    latestShipmentByOrgAndSender,
    oneYearAgo
  );

  return { inactiveCustomers, oneYearAgo };
}
