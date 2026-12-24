import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/auth/requirePermission";
import { orgWhere } from "@/lib/tenant/prismaScope";
import { creditNoteOrgFilter } from "@/lib/tenant/findOrgCreditNote";
import { generateVendorInvoiceNumber } from "@/lib/server/ledger";
import {
  buildShipment360Analytics,
  type NoteInput360,
} from "@/lib/shipments/shipment360";

const PEER_SELECT = {
  id: true,
  trackingId: true,
  invoiceNumber: true,
  senderName: true,
  recipientName: true,
  destination: true,
  vendor: true,
  serviceMode: true,
  weight: true,
  totalWeight: true,
  totalCost: true,
  cos: true,
  deliveryStatus: true,
  trackingStatus: true,
  invoiceStatus: true,
  trackingStatusHistory: true,
  shipmentDate: true,
} as const;

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requirePermission(request, "view_shipments");
    if (auth.error) return auth.error;
    const session = auth.session;

    const { id } = await params;
    const shipmentId = parseInt(id, 10);
    if (isNaN(shipmentId) || shipmentId <= 0) {
      return NextResponse.json({ error: "Invalid shipment ID" }, { status: 400 });
    }

    const [shipment, organization] = await Promise.all([
      prisma.shipment.findFirst({
        where: orgWhere(session, { id: shipmentId }),
        include: {
          invoices: {
            include: {
              customer: true,
              vendor: true,
              allocations: {
                select: { amount: true, paymentId: true },
              },
            },
            orderBy: { id: "asc" },
          },
        },
      }),
      prisma.organization.findUnique({
        where: { id: session.organizationId },
        select: { name: true, currency: true },
      }),
    ]);

    if (!shipment) {
      return NextResponse.json({ error: "Shipment not found" }, { status: 404 });
    }

    const currency = organization?.currency || "PKR";

    // Also resolve companion vendor/customer invoices by invoiceNumber if not linked by shipmentId
    const linkedInvoices = shipment.invoices ?? [];
    const candidateInvNumbers = new Set<string>();
    if (shipment.invoiceNumber) {
      candidateInvNumbers.add(shipment.invoiceNumber);
      if (/^\d+$/.test(shipment.invoiceNumber)) {
        candidateInvNumbers.add(generateVendorInvoiceNumber(shipment.invoiceNumber));
      }
    }
    for (const inv of linkedInvoices) {
      candidateInvNumbers.add(inv.invoiceNumber);
    }

    const extraInvoices =
      candidateInvNumbers.size > 0
        ? await prisma.invoice.findMany({
            where: orgWhere(session, {
              invoiceNumber: { in: Array.from(candidateInvNumbers) },
              id: { notIn: linkedInvoices.map((i) => i.id) },
            }),
            include: {
              customer: true,
              vendor: true,
              allocations: { select: { amount: true, paymentId: true } },
            },
          })
        : [];

    const allInvoices = [...linkedInvoices, ...extraInvoices];
    const invoiceIds = allInvoices.map((i) => i.id);
    const invoiceNumbers = allInvoices.map((i) => i.invoiceNumber);

    const customerInv =
      allInvoices.find((i) => i.profile === "Customer" || (!i.profile && i.customerId && !i.vendorId)) ?? null;
    const vendorInv =
      allInvoices.find((i) => i.profile === "Vendor" || (!i.profile && i.vendorId && !i.customerId)) ?? null;

    const senderName = (shipment.senderName || "").trim();
    const recipientName = (shipment.recipientName || "").trim();
    const vendorName = (shipment.vendor || "").trim();
    const destination = (shipment.destination || "").trim();

    // Parallel org-scoped queries for payments, notes, party profiles, and benchmark peers
    const [
      payments,
      creditNotes,
      debitNotes,
      customerProfile,
      recipientProfile,
      vendorProfile,
      lanePeers,
      customerPeers,
      vendorPeers,
    ] = await Promise.all([
      invoiceIds.length > 0 || invoiceNumbers.length > 0
        ? prisma.payment.findMany({
            where: orgWhere(session, {
              OR: [
                ...(invoiceNumbers.length > 0
                  ? [{ invoice: { in: invoiceNumbers } }]
                  : []),
                ...(invoiceIds.length > 0
                  ? [{ allocations: { some: { invoiceId: { in: invoiceIds } } } }]
                  : []),
              ],
            }),
            select: {
              id: true,
              transactionType: true,
              date: true,
              amount: true,
              mode: true,
              reference: true,
              invoice: true,
              description: true,
              allocations: { select: { invoiceId: true, amount: true } },
            },
            orderBy: { date: "desc" },
            take: 100,
          })
        : Promise.resolve([]),
      invoiceIds.length > 0
        ? prisma.creditNote.findMany({
            where: {
              ...creditNoteOrgFilter(session),
              invoiceId: { in: invoiceIds },
            },
            select: {
              id: true,
              creditNoteNumber: true,
              type: true,
              amount: true,
              date: true,
              description: true,
              currency: true,
            },
            orderBy: { date: "desc" },
          })
        : Promise.resolve([]),
      invoiceIds.length > 0
        ? prisma.debitNote.findMany({
            where: {
              organizationId: session.organizationId,
              billId: { in: invoiceIds },
            },
            select: {
              id: true,
              debitNoteNumber: true,
              type: true,
              amount: true,
              date: true,
              description: true,
              currency: true,
            },
            orderBy: { date: "desc" },
          })
        : Promise.resolve([]),
      customerInv?.customer
        ? Promise.resolve(customerInv.customer)
        : senderName
        ? prisma.customers.findFirst({
            where: orgWhere(session, {
              OR: [
                { CompanyName: senderName },
                { PersonName: senderName },
              ],
            }),
          })
        : Promise.resolve(null),
      recipientName
        ? prisma.recipients.findFirst({
            where: orgWhere(session, {
              OR: [
                { CompanyName: recipientName },
                { PersonName: recipientName },
              ],
            }),
          })
        : Promise.resolve(null),
      vendorInv?.vendor
        ? Promise.resolve(vendorInv.vendor)
        : vendorName
        ? prisma.vendors.findFirst({
            where: orgWhere(session, {
              OR: [
                { CompanyName: vendorName },
                { PersonName: vendorName },
              ],
            }),
          })
        : Promise.resolve(null),
      destination
        ? prisma.shipment.findMany({
            where: orgWhere(session, { destination }),
            select: PEER_SELECT,
            orderBy: { shipmentDate: "desc" },
            take: 350,
          })
        : Promise.resolve([]),
      senderName
        ? prisma.shipment.findMany({
            where: orgWhere(session, { senderName }),
            select: PEER_SELECT,
            orderBy: { shipmentDate: "desc" },
            take: 350,
          })
        : Promise.resolve([]),
      vendorName
        ? prisma.shipment.findMany({
            where: orgWhere(session, { vendor: vendorName }),
            select: PEER_SELECT,
            orderBy: { shipmentDate: "desc" },
            take: 350,
          })
        : Promise.resolve([]),
    ]);

    const notes: NoteInput360[] = [
      ...creditNotes.map((cn) => ({
        id: cn.id,
        number: cn.creditNoteNumber,
        kind: "CREDIT_NOTE" as const,
        type: cn.type,
        amount: cn.amount,
        date: cn.date,
        description: cn.description,
        currency: cn.currency,
      })),
      ...debitNotes.map((dn) => ({
        id: dn.id,
        number: dn.debitNoteNumber,
        kind: "DEBIT_NOTE" as const,
        type: dn.type,
        amount: dn.amount,
        date: dn.date,
        description: dn.description,
        currency: dn.currency,
      })),
    ].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

    const analytics = buildShipment360Analytics({
      shipment,
      currency,
      invoices: allInvoices,
      payments,
      notes,
      lanePeers,
      customerPeers,
      vendorPeers,
    });

    return NextResponse.json({
      ...analytics,
      parties: {
        customer: customerProfile
          ? {
              id: customerProfile.id,
              CompanyName: customerProfile.CompanyName,
              PersonName: customerProfile.PersonName,
              Email: customerProfile.Email,
              Phone: customerProfile.Phone,
              City: customerProfile.City,
              Country: customerProfile.Country,
              Address: customerProfile.Address,
              ActiveStatus: customerProfile.ActiveStatus,
              currentBalance: Number(customerProfile.currentBalance || 0),
            }
          : null,
        recipient: recipientProfile
          ? {
              id: recipientProfile.id,
              CompanyName: recipientProfile.CompanyName,
              PersonName: recipientProfile.PersonName,
              Email: recipientProfile.Email,
              Phone: recipientProfile.Phone,
              City: recipientProfile.City,
              State: recipientProfile.State,
              Zip: recipientProfile.Zip,
              Country: recipientProfile.Country,
              Address: recipientProfile.Address,
              isRemoteArea: Boolean(recipientProfile.isRemoteArea),
            }
          : null,
        vendor: vendorProfile
          ? {
              id: vendorProfile.id,
              CompanyName: vendorProfile.CompanyName,
              PersonName: vendorProfile.PersonName,
              Email: vendorProfile.Email,
              Phone: vendorProfile.Phone,
              City: vendorProfile.City,
              Country: vendorProfile.Country,
              Address: vendorProfile.Address,
            }
          : null,
      },
      organization: {
        name: organization?.name || "",
        currency,
      },
      generatedAt: new Date().toISOString(),
    });
  } catch (error) {
    console.error("Error generating Shipment 360 profile:", error);
    return NextResponse.json(
      { error: "Failed to load Shipment 360° profile" },
      { status: 500 }
    );
  }
}
