import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/auth/requirePermission";
import { orgWhere } from "@/lib/tenant/prismaScope";
import { creditNoteOrgFilter } from "@/lib/tenant/findOrgCreditNote";
import { generateVendorInvoiceNumber } from "@/lib/server/ledger";
import { money } from "@/lib/money";
import {
  buildCustomer360Analytics,
  resolvePeriodBounds,
} from "@/lib/customers/customer360";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const customerId = parseInt(id, 10);

    if (isNaN(customerId) || customerId <= 0) {
      return NextResponse.json(
        { error: "Invalid customer ID" },
        { status: 400 }
      );
    }

    const auth = await requirePermission(req, "view_customers");
    if (auth.error) return auth.error;
    const session = auth.session;

    const { searchParams } = new URL(req.url);
    const periodParam = searchParams.get("period") || "12m";
    const fromDateParam = searchParams.get("fromDate");
    const toDateParam = searchParams.get("toDate");

    const period = resolvePeriodBounds(periodParam, fromDateParam, toDateParam);

    const [customer, organization] = await Promise.all([
      prisma.customers.findFirst({
        where: orgWhere(session, { id: customerId }),
      }),
      prisma.organization.findUnique({
        where: { id: session.organizationId },
        select: { name: true, currency: true },
      }),
    ]);

    if (!customer) {
      return NextResponse.json(
        { error: "Customer not found" },
        { status: 404 }
      );
    }

    const companyName = (customer.CompanyName || "").trim();
    const currency = organization?.currency || "PKR";

    // Parallel org-scoped queries with tight projections — zero N+1 loops
    const [
      allShipments,
      customerInvoices,
      payments,
      creditNotes,
      transactions,
      orgCustomerCount,
      orgRevenueGroups,
    ] = await Promise.all([
      companyName
        ? prisma.shipment.findMany({
            where: orgWhere(session, {
              OR: [
                { senderName: companyName },
                { recipientName: companyName },
              ],
            }),
            select: {
              id: true,
              trackingId: true,
              invoiceNumber: true,
              referenceNumber: true,
              senderName: true,
              recipientName: true,
              destination: true,
              deliveryStatus: true,
              trackingStatus: true,
              invoiceStatus: true,
              shippingMode: true,
              packaging: true,
              vendor: true,
              serviceMode: true,
              weight: true,
              totalWeight: true,
              totalPackages: true,
              amount: true,
              totalCost: true,
              cos: true,
              shipmentDate: true,
              createdAt: true,
            },
            orderBy: { shipmentDate: "desc" },
            take: 2500,
          })
        : Promise.resolve([]),
      prisma.invoice.findMany({
        where: orgWhere(session, {
          customerId,
          profile: "Customer",
        }),
        select: {
          id: true,
          invoiceNumber: true,
          invoiceDate: true,
          trackingNumber: true,
          destination: true,
          weight: true,
          profile: true,
          status: true,
          totalAmount: true,
          currency: true,
          shipmentId: true,
          createdAt: true,
          allocations: {
            select: { amount: true, paymentId: true },
          },
        },
        orderBy: { invoiceDate: "desc" },
        take: 1500,
      }),
      prisma.payment.findMany({
        where: orgWhere(session, {
          transactionType: "INCOME",
          OR: [
            { fromCustomerId: customerId },
            ...(companyName ? [{ fromCustomer: companyName }] : []),
          ],
        }),
        select: {
          id: true,
          transactionType: true,
          category: true,
          date: true,
          amount: true,
          mode: true,
          reference: true,
          invoice: true,
          description: true,
          allocations: {
            select: { invoiceId: true, amount: true },
          },
        },
        orderBy: { date: "desc" },
        take: 1000,
      }),
      prisma.creditNote.findMany({
        where: { ...creditNoteOrgFilter(session), customerId },
        select: {
          id: true,
          creditNoteNumber: true,
          type: true,
          amount: true,
          date: true,
          description: true,
          currency: true,
          invoiceId: true,
        },
        orderBy: { date: "desc" },
        take: 500,
      }),
      prisma.customerTransaction.findMany({
        where: orgWhere(session, { customerId }),
        select: {
          id: true,
          type: true,
          amount: true,
          description: true,
          reference: true,
          invoice: true,
          previousBalance: true,
          newBalance: true,
          createdAt: true,
        },
        orderBy: { createdAt: "desc" },
        take: 1000,
      }),
      prisma.customers.count({
        where: orgWhere(session),
      }),
      prisma.shipment.groupBy({
        by: ["senderName"],
        where: orgWhere(session),
        _sum: { totalCost: true },
      }),
    ]);

    const sentShipments = allShipments.filter(
      (s) => s.senderName === companyName
    );
    const receivedShipments = allShipments.filter(
      (s) => s.recipientName === companyName
    );

    // Fetch matching vendor bills in a single query for accurate gross profit / margin
    const shipmentIds = Array.from(
      new Set([
        ...sentShipments.map((s) => s.id),
        ...customerInvoices
          .map((inv) => inv.shipmentId)
          .filter((sid): sid is number => sid != null),
      ])
    );
    const vendorInvoiceNumberMap = new Map<string, string>(); // vendorInvNo -> customerInvNo
    for (const inv of customerInvoices) {
      vendorInvoiceNumberMap.set(
        generateVendorInvoiceNumber(inv.invoiceNumber),
        inv.invoiceNumber
      );
    }
    for (const sh of sentShipments) {
      if (sh.invoiceNumber) {
        vendorInvoiceNumberMap.set(
          generateVendorInvoiceNumber(sh.invoiceNumber),
          sh.invoiceNumber
        );
      }
    }
    const vendorInvNumbers = Array.from(vendorInvoiceNumberMap.keys());

    const vendorInvoices =
      shipmentIds.length > 0 || vendorInvNumbers.length > 0
        ? await prisma.invoice.findMany({
            where: orgWhere(session, {
              profile: "Vendor",
              status: { not: "Cancelled" },
              OR: [
                ...(shipmentIds.length > 0
                  ? [{ shipmentId: { in: shipmentIds.slice(0, 1500) } }]
                  : []),
                ...(vendorInvNumbers.length > 0
                  ? [{ invoiceNumber: { in: vendorInvNumbers.slice(0, 1500) } }]
                  : []),
              ],
            }),
            select: {
              invoiceNumber: true,
              shipmentId: true,
              totalAmount: true,
            },
          })
        : [];

    const vendorCostByShipmentId = new Map<number, number>();
    const vendorCostByCustomerInvoiceNumber = new Map<string, number>();
    for (const vInv of vendorInvoices) {
      const amt = money(vInv.totalAmount);
      if (vInv.shipmentId != null) {
        vendorCostByShipmentId.set(vInv.shipmentId, amt);
      }
      const customerInvNo = vendorInvoiceNumberMap.get(vInv.invoiceNumber);
      if (customerInvNo) {
        vendorCostByCustomerInvoiceNumber.set(customerInvNo, amt);
      }
    }

    // Compute org-level rank & total revenue across customers
    const sortedOrgRevenues = orgRevenueGroups
      .filter((g) => Boolean((g.senderName || "").trim()))
      .map((g) => ({
        name: (g.senderName || "").trim(),
        revenue: money(g._sum.totalCost),
      }))
      .sort((a, b) => b.revenue - a.revenue);

    const orgTotalRevenue = sortedOrgRevenues.reduce(
      (s, g) => s + g.revenue,
      0
    );
    const rankIndex = sortedOrgRevenues.findIndex(
      (g) => g.name.toLowerCase() === companyName.toLowerCase()
    );
    const orgRank = rankIndex >= 0 ? rankIndex + 1 : null;

    const payload = buildCustomer360Analytics({
      customer,
      currency,
      period,
      sentShipments,
      receivedShipments,
      customerInvoices,
      vendorCostByShipmentId,
      vendorCostByCustomerInvoiceNumber,
      payments,
      creditNotes,
      transactions,
      orgRank,
      orgCustomerCount,
      orgTotalRevenue,
    });

    return NextResponse.json({
      ...payload,
      organization: {
        name: organization?.name || "",
        currency,
      },
      generatedAt: new Date().toISOString(),
    });
  } catch (error) {
    console.error("Error generating Customer 360 profile:", error);
    return NextResponse.json(
      { error: "Failed to load Customer 360° profile" },
      { status: 500 }
    );
  }
}
