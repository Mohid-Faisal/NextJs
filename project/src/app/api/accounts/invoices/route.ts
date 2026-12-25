import { Country } from "country-state-city";
import { prisma } from "@/lib/prisma";
import { createHandler, HttpError, ok } from "@/lib/api/handler";
import { orgData, orgWhere } from "@/lib/core/tenant";
import { money, parseListPaging } from "@/lib/core/format";
import { parseDateInputAsLocalDate } from "@/lib/noteFormats";
import { calculateInvoicePaymentStatus } from "@/lib/accounts/invoicePayments";
import { addCustomerTransaction, addVendorTransaction, createJournalEntryForTransaction } from "@/lib/server/ledger";

export const GET = createHandler(
  { permission: "view_revenue", errorMessage: "Failed to fetch invoices" },
  async ({ session, searchParams }) => {
    const { page, take: pageSize, skip } = parseListPaging(searchParams, 10);
    const search = searchParams.get("search") || "";
    const status = searchParams.get("status") || "";
    const profile = searchParams.get("profile") || "";
    const fromDate = searchParams.get("fromDate");
    const toDate = searchParams.get("toDate");
    const sortField = searchParams.get("sortField") || "createdAt";
    const sortOrder = searchParams.get("sortOrder") || "desc";
    const shipmentId = searchParams.get("shipmentId");
    const agency = searchParams.get("agency");

    const where: any = { ...orgWhere(session) };
    if (shipmentId) where.shipmentId = parseInt(shipmentId, 10);
    if (profile) where.profile = profile;
    if (agency && agency !== "All") where.shipment = { agency };

    if (search) {
      const searchLower = search.toLowerCase().trim();
      const matchingCountryCodes = searchLower
        ? Country.getAllCountries()
            .filter((c) => c.name.toLowerCase().includes(searchLower) || c.isoCode.toLowerCase().includes(searchLower))
            .map((c) => c.isoCode)
        : [];
      const searchNum = parseFloat(search);
      const searchConditions: any[] = [
        { invoiceNumber: { contains: search } },
        { trackingNumber: { contains: search } },
        { destination: { contains: search } },
        { customer: { OR: [{ CompanyName: { contains: search } }, { PersonName: { contains: search } }] } },
        { vendor: { OR: [{ CompanyName: { contains: search } }, { PersonName: { contains: search } }] } },
        ...(matchingCountryCodes.length > 0 ? [{ destination: { in: matchingCountryCodes } }] : []),
        ...(!isNaN(searchNum) ? [{ totalAmount: { gte: searchNum * 0.99, lte: searchNum * 1.01 } }] : []),
      ];
      if (profile) where.AND = [{ profile }, { OR: searchConditions }];
      else where.OR = searchConditions;
    }

    if (status && status !== "All") where.status = status;

    if (fromDate || toDate) {
      where.invoiceDate = {
        ...(fromDate ? { gte: new Date(fromDate.length === 10 ? `${fromDate}T00:00:00.000Z` : fromDate) } : {}),
        ...(toDate ? { lte: new Date(toDate.length === 10 ? `${toDate}T23:59:59.999Z` : toDate) } : {}),
      };
    }

    const orderBy: any = sortField === "shipmentDate" ? { shipment: { shipmentDate: sortOrder } } : { [sortField]: sortOrder };
    const whereForCounts: any = { ...where };
    delete whereForCounts.status;

    const [invoices, total, totalAmountResult, statusCountsRows] = await Promise.all([
      prisma.invoice.findMany({
        where,
        include: { customer: true, vendor: true, shipment: true },
        orderBy,
        skip,
        take: pageSize,
      }),
      prisma.invoice.count({ where }),
      prisma.invoice.aggregate({ where, _sum: { totalAmount: true } }),
      prisma.invoice.groupBy({ by: ["status"], where: whereForCounts, _count: { _all: true } }),
    ]);

    const statusCounts: Record<string, number> = {};
    let allStatusCount = 0;
    for (const row of statusCountsRows) {
      const count = row._count._all;
      statusCounts[row.status || "Unknown"] = count;
      allStatusCount += count;
    }

    const invoicesWithRemainingAmount = await Promise.all(
      invoices.map(async (inv) => {
        const st = await calculateInvoicePaymentStatus(prisma, inv.invoiceNumber, money(inv.totalAmount), session.organizationId, inv.id);
        return { ...inv, remainingAmount: st.remainingAmount };
      })
    );

    return ok({
      invoices: invoicesWithRemainingAmount,
      total,
      totalAmount: money(totalAmountResult._sum.totalAmount),
      statusCounts,
      allStatusCount,
      page,
      totalPages: pageSize ? Math.ceil(total / pageSize) : 1,
    });
  }
);

export const POST = createHandler(
  { permission: "manage_billing", errorMessage: "Failed to create invoice" },
  async ({ req, session }) => {
    const body = await req.json();
    const {
      invoiceNumber,
      invoiceDate,
      receiptNumber,
      trackingNumber,
      destination,
      dayWeek,
      weight,
      profile,
      fscCharges,
      discount,
      lineItems,
      customerId,
      vendorId,
      shipmentId,
      disclaimer,
      totalAmount,
      currency,
      status,
    } = body;

    const parsedCustomerId = customerId ? parseInt(customerId, 10) : null;
    const parsedVendorId = vendorId ? parseInt(vendorId, 10) : null;
    const parsedShipmentId = shipmentId ? parseInt(shipmentId, 10) : null;

    const [cust, ven, ship] = await Promise.all([
      parsedCustomerId ? prisma.customers.findFirst({ where: orgWhere(session, { id: parsedCustomerId }), select: { id: true } }) : true,
      parsedVendorId ? prisma.vendors.findFirst({ where: orgWhere(session, { id: parsedVendorId }), select: { id: true } }) : true,
      parsedShipmentId ? prisma.shipment.findFirst({ where: orgWhere(session, { id: parsedShipmentId }), select: { id: true } }) : true,
    ]);
    if (!cust) throw new HttpError(400, "Customer not found");
    if (!ven) throw new HttpError(400, "Vendor not found");
    if (!ship) throw new HttpError(400, "Shipment not found");

    const invAmount = parseFloat(totalAmount) || 0;
    const invDate = parseDateInputAsLocalDate(invoiceDate);

    const invoice = await prisma.$transaction(
      async (tx) => {
        const created = await tx.invoice.create({
          data: orgData(session, {
            invoiceNumber,
            invoiceDate: invDate,
            receiptNumber,
            trackingNumber,
            destination,
            dayWeek,
            weight: parseFloat(weight),
            profile,
            fscCharges: parseFloat(fscCharges || 0),
            discount: parseFloat(discount || 0),
            lineItems,
            customerId: parsedCustomerId,
            vendorId: parsedVendorId,
            shipmentId: parsedShipmentId,
            disclaimer,
            totalAmount: parseFloat(totalAmount),
            currency,
            status: status || "Unpaid",
          }),
          include: { customer: true, vendor: true, shipment: true },
        });

        if (invAmount > 0) {
          const isCust = Boolean(parsedCustomerId || profile === "Customer");
          const isVen = !isCust && Boolean(parsedVendorId || profile === "Vendor");
          if (isCust || isVen) {
            if (!parsedShipmentId && isCust && parsedCustomerId) {
              await addCustomerTransaction(
                tx,
                parsedCustomerId,
                "DEBIT",
                invAmount,
                `Invoice ${invoiceNumber}${destination ? ` | ${destination}` : ""}`,
                invoiceNumber,
                invoiceNumber,
                invDate,
                session.organizationId
              );
            } else if (!parsedShipmentId && isVen && parsedVendorId) {
              await addVendorTransaction(
                tx,
                parsedVendorId,
                "DEBIT",
                invAmount,
                `Vendor bill ${invoiceNumber}${destination ? ` | ${destination}` : ""}`,
                invoiceNumber,
                invoiceNumber,
                invDate,
                session.organizationId
              );
            }
            const existingJE = await tx.journalEntry.findFirst({
              where: orgWhere(session, { reference: invoiceNumber }),
              select: { id: true },
            });
            if (!existingJE) {
              const prefix = isCust ? "Customer invoice" : "Vendor bill";
              await createJournalEntryForTransaction(
                tx,
                isCust ? "CUSTOMER_DEBIT" : "VENDOR_DEBIT",
                invAmount,
                `${prefix} ${invoiceNumber}${trackingNumber ? ` for shipment ${trackingNumber}` : ""}`,
                invoiceNumber,
                invoiceNumber,
                invDate,
                session.organizationId
              );
            }
          }
        }

        return created;
      },
      { timeout: 30000 }
    );

    return ok(invoice);
  }
);
