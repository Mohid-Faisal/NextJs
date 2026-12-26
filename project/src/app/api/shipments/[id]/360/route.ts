import { prisma } from "@/lib/prisma";
import { createHandler, fail, ok } from "@/lib/api/handler";
import { creditNoteOrgFilter, orgWhere } from "@/lib/core/tenant";
import { generateVendorInvoiceNumber } from "@/lib/core/format";
import { findInvoiceByProfile } from "@/lib/analytics/shared360";
import { buildShipment360Analytics, type NoteInput360 } from "@/lib/shipments/shipment360";

const BASE_PARTY_SELECT = {
  id: true,
  CompanyName: true,
  PersonName: true,
  Email: true,
  Phone: true,
  City: true,
  Country: true,
  Address: true,
} as const;

const CUSTOMER_PARTY_SELECT = {
  ...BASE_PARTY_SELECT,
  ActiveStatus: true,
  currentBalance: true,
} as const;

const RECIPIENT_PARTY_SELECT = {
  ...BASE_PARTY_SELECT,
  State: true,
  Zip: true,
  isRemoteArea: true,
} as const;

const INVOICE_SELECT = {
  id: true,
  invoiceNumber: true,
  invoiceDate: true,
  profile: true,
  status: true,
  totalAmount: true,
  currency: true,
  customerId: true,
  vendorId: true,
  customer: { select: CUSTOMER_PARTY_SELECT },
  vendor: { select: BASE_PARTY_SELECT },
  allocations: { select: { amount: true, paymentId: true } },
} as const;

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

interface BaseParty {
  id: number;
  CompanyName: string;
  PersonName: string;
  Email: string;
  Phone: string;
  City: string;
  Country: string;
  Address: string;
}

function pickBaseParty(p: BaseParty): BaseParty {
  return {
    id: p.id,
    CompanyName: p.CompanyName,
    PersonName: p.PersonName,
    Email: p.Email,
    Phone: p.Phone,
    City: p.City,
    Country: p.Country,
    Address: p.Address,
  };
}

export const GET = createHandler(
  {
    permission: "view_shipments",
    parseIdParam: "id",
    errorMessage: "Failed to load Shipment 360° profile",
  },
  async ({ session, id: shipmentId }) => {
    const [shipment, organization] = await Promise.all([
      prisma.shipment.findFirst({
        where: orgWhere(session, { id: shipmentId }),
        include: { invoices: { select: INVOICE_SELECT, orderBy: { id: "asc" } } },
      }),
      prisma.organization.findUnique({
        where: { id: session.organizationId },
        select: { name: true, currency: true },
      }),
    ]);

    if (!shipment) return fail("Shipment not found", 404);

    const currency = organization?.currency || "PKR";

    // Resolve companion vendor (+2) / customer invoices by invoiceNumber if not linked by shipmentId
    const linkedInvoices = shipment.invoices ?? [];
    const hasLinkedCustomer = Boolean(findInvoiceByProfile(linkedInvoices, "Customer"));
    const hasLinkedVendor = Boolean(findInvoiceByProfile(linkedInvoices, "Vendor"));

    const candidateInvNumbers = new Set<string>(linkedInvoices.map((i) => i.invoiceNumber));
    if (shipment.invoiceNumber) {
      candidateInvNumbers.add(shipment.invoiceNumber);
      if (/^\d+$/.test(shipment.invoiceNumber)) {
        candidateInvNumbers.add(generateVendorInvoiceNumber(shipment.invoiceNumber));
      }
    }

    const extraInvoices =
      (!hasLinkedCustomer || !hasLinkedVendor) && candidateInvNumbers.size > 0
        ? await prisma.invoice.findMany({
            where: orgWhere(session, {
              invoiceNumber: { in: Array.from(candidateInvNumbers) },
              id: { notIn: linkedInvoices.map((i) => i.id) },
            }),
            select: INVOICE_SELECT,
          })
        : [];

    const allInvoices = [...linkedInvoices, ...extraInvoices];
    const invoiceIds = allInvoices.map((i) => i.id);
    const invoiceNumbers = allInvoices.map((i) => i.invoiceNumber);
    const customerInv = findInvoiceByProfile(allInvoices, "Customer");
    const vendorInv = findInvoiceByProfile(allInvoices, "Vendor");

    const senderName = (shipment.senderName || "").trim();
    const recipientName = (shipment.recipientName || "").trim();
    const vendorName = (shipment.vendor || "").trim();
    const destination = (shipment.destination || "").trim();

    const nameFilter = (name: string) =>
      orgWhere(session, { OR: [{ CompanyName: name }, { PersonName: name }] });
    const fetchPeers = (filter: Record<string, string>) =>
      prisma.shipment.findMany({
        where: orgWhere(session, filter),
        select: PEER_SELECT,
        orderBy: { shipmentDate: "desc" },
        take: 350,
      });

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
                ...(invoiceNumbers.length > 0 ? [{ invoice: { in: invoiceNumbers } }] : []),
                ...(invoiceIds.length > 0 ? [{ allocations: { some: { invoiceId: { in: invoiceIds } } } }] : []),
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
            where: { ...creditNoteOrgFilter(session), invoiceId: { in: invoiceIds } },
            select: { id: true, creditNoteNumber: true, type: true, amount: true, date: true, description: true, currency: true },
            orderBy: { date: "desc" },
          })
        : Promise.resolve([]),
      invoiceIds.length > 0
        ? prisma.debitNote.findMany({
            where: orgWhere(session, { billId: { in: invoiceIds } }),
            select: { id: true, debitNoteNumber: true, type: true, amount: true, date: true, description: true, currency: true },
            orderBy: { date: "desc" },
          })
        : Promise.resolve([]),
      customerInv?.customer
        ? Promise.resolve(customerInv.customer)
        : senderName
          ? prisma.customers.findFirst({ where: nameFilter(senderName), select: CUSTOMER_PARTY_SELECT })
          : Promise.resolve(null),
      recipientName
        ? prisma.recipients.findFirst({ where: nameFilter(recipientName), select: RECIPIENT_PARTY_SELECT })
        : Promise.resolve(null),
      vendorInv?.vendor
        ? Promise.resolve(vendorInv.vendor)
        : vendorName
          ? prisma.vendors.findFirst({ where: nameFilter(vendorName), select: BASE_PARTY_SELECT })
          : Promise.resolve(null),
      destination ? fetchPeers({ destination }) : Promise.resolve([]),
      senderName ? fetchPeers({ senderName }) : Promise.resolve([]),
      vendorName ? fetchPeers({ vendor: vendorName }) : Promise.resolve([]),
    ]);

    const notes: NoteInput360[] = [
      ...creditNotes.map(({ creditNoteNumber, ...cn }) => ({ ...cn, number: creditNoteNumber, kind: "CREDIT_NOTE" as const })),
      ...debitNotes.map(({ debitNoteNumber, ...dn }) => ({ ...dn, number: debitNoteNumber, kind: "DEBIT_NOTE" as const })),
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

    return ok({
      ...analytics,
      parties: {
        customer: customerProfile
          ? {
              ...pickBaseParty(customerProfile),
              ActiveStatus: customerProfile.ActiveStatus,
              currentBalance: Number(customerProfile.currentBalance || 0),
            }
          : null,
        recipient: recipientProfile
          ? {
              ...pickBaseParty(recipientProfile),
              State: recipientProfile.State,
              Zip: recipientProfile.Zip,
              isRemoteArea: Boolean(recipientProfile.isRemoteArea),
            }
          : null,
        vendor: vendorProfile ? pickBaseParty(vendorProfile) : null,
      },
      organization: { name: organization?.name || "", currency },
      generatedAt: new Date().toISOString(),
    });
  }
);
