import { prisma } from "@/lib/prisma";
import { createHandler, ok } from "@/lib/api/handler";
import { ensureMarketplaceReady } from "@/lib/marketplace/store";

export const GET = createHandler(
  { auth: "superAdmin", errorMessage: "Failed to load SaaS marketplace records." },
  async () => {
    await ensureMarketplaceReady();
    const [rawInquiries, rawVendors] = await Promise.all([
      prisma.marketplaceInquiry.findMany({
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          referenceCode: true,
          customerUserId: true,
          customerType: true,
          customerName: true,
          companyName: true,
          customerEmail: true,
          customerPhone: true,
          serviceMode: true,
          cargoType: true,
          originCountry: true,
          originCity: true,
          destinationCountry: true,
          destinationCity: true,
          weightKg: true,
          volumeCbm: true,
          pieces: true,
          incoterm: true,
          targetDate: true,
          budgetMax: true,
          currency: true,
          notes: true,
          status: true,
          emailVerified: true,
          awardedQuoteId: true,
          createdAt: true,
          quotes: {
            orderBy: { price: "asc" },
            select: {
              id: true,
              price: true,
              currency: true,
              transitDaysMin: true,
              transitDaysMax: true,
              serviceIncluded: true,
              status: true,
              vendor: { select: { id: true, companyName: true, contactEmail: true, organizationId: true } },
            },
          },
          _count: { select: { messages: true, quotes: true } },
        },
      }),
      prisma.marketplaceVendor.findMany({
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          organizationId: true,
          userId: true,
          companyName: true,
          providerType: true,
          country: true,
          city: true,
          contactEmail: true,
          contactPhone: true,
          website: true,
          description: true,
          verified: true,
          emailVerified: true,
          isActive: true,
          rating: true,
          completedShipments: true,
          createdAt: true,
          _count: { select: { quotes: true } },
        },
      }),
    ]);

    const userIds = Array.from(new Set([...rawInquiries.map((i) => i.customerUserId), ...rawVendors.map((v) => v.userId)].filter((id): id is number => id !== null)));
    const orgIds = Array.from(new Set(rawVendors.map((v) => v.organizationId).filter((id): id is number => id !== null)));

    const [users, orgs] = await Promise.all([
      userIds.length
        ? prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true, email: true, memberships: { take: 1, select: { organization: { select: { id: true, name: true, status: true } } } } } })
        : Promise.resolve([]),
      orgIds.length
        ? prisma.organization.findMany({ where: { id: { in: orgIds } }, select: { id: true, name: true, status: true } })
        : Promise.resolve([]),
    ]);
    const userMap = new Map(users.map((u) => [u.id, u]));
    const orgMap = new Map(orgs.map((o) => [o.id, o]));

    const inquiries = rawInquiries.map((inq) => {
      const saasUser = inq.customerUserId ? userMap.get(inq.customerUserId) : null;
      const saasOrg = saasUser?.memberships?.[0]?.organization ?? null;
      return {
        id: inq.id, referenceCode: inq.referenceCode, accountSource: inq.customerUserId ? ("SAAS" as const) : ("GUEST" as const),
        saasUser: saasUser ? { id: saasUser.id, name: saasUser.name, email: saasUser.email, organizationName: saasOrg?.name ?? null, organizationStatus: saasOrg?.status ?? null } : null,
        customerType: inq.customerType, customerName: inq.customerName, companyName: inq.companyName, customerEmail: inq.customerEmail, customerPhone: inq.customerPhone,
        serviceMode: inq.serviceMode, cargoType: inq.cargoType, originCountry: inq.originCountry, originCity: inq.originCity, destinationCountry: inq.destinationCountry, destinationCity: inq.destinationCity,
        weightKg: inq.weightKg, volumeCbm: inq.volumeCbm, pieces: inq.pieces, incoterm: inq.incoterm, targetDate: inq.targetDate, budgetMax: inq.budgetMax, currency: inq.currency,
        notes: inq.notes, status: inq.status, emailVerified: inq.emailVerified, awardedQuoteId: inq.awardedQuoteId,
        quoteCount: inq._count.quotes, messageCount: inq._count.messages, createdAt: inq.createdAt.toISOString(),
        quotes: inq.quotes.map((q) => ({ id: q.id, vendorName: q.vendor.companyName, vendorEmail: q.vendor.contactEmail, vendorAccountSource: q.vendor.organizationId ? "SAAS" : "GUEST", price: q.price, currency: q.currency, transitDaysMin: q.transitDaysMin, transitDaysMax: q.transitDaysMax, serviceIncluded: q.serviceIncluded, status: q.status })),
      };
    });

    const vendors = rawVendors.map((v) => {
      const saasOrg = v.organizationId ? orgMap.get(v.organizationId) : null;
      const saasUser = v.userId ? userMap.get(v.userId) : null;
      return {
        id: v.id, accountSource: v.organizationId || v.userId ? ("SAAS" as const) : ("GUEST" as const), organizationId: v.organizationId,
        saasOrganizationName: saasOrg?.name ?? saasUser?.memberships?.[0]?.organization?.name ?? null,
        saasOrganizationStatus: saasOrg?.status ?? saasUser?.memberships?.[0]?.organization?.status ?? null,
        companyName: v.companyName, providerType: v.providerType, country: v.country, city: v.city, contactEmail: v.contactEmail,
        contactPhone: v.contactPhone, website: v.website, description: v.description, verified: v.verified, emailVerified: v.emailVerified,
        isActive: v.isActive, rating: v.rating, completedShipments: v.completedShipments, quoteCount: v._count.quotes, createdAt: v.createdAt.toISOString(),
      };
    });

    return ok({
      stats: {
        totalInquiries: inquiries.length, saasInquiries: inquiries.filter((i) => i.accountSource === "SAAS").length, guestInquiries: inquiries.filter((i) => i.accountSource === "GUEST").length, pendingVerificationInquiries: inquiries.filter((i) => !i.emailVerified).length,
        totalVendors: vendors.length, saasVendors: vendors.filter((v) => v.accountSource === "SAAS").length, guestVendors: vendors.filter((v) => v.accountSource === "GUEST").length, pendingVerificationVendors: vendors.filter((v) => !v.emailVerified).length,
      },
      inquiries, vendors,
    });
  }
);
