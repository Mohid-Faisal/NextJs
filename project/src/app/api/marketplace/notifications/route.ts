import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { fail, ok, withMarketplaceAuth } from "@/lib/api/handler";
import { parseMarketplaceBody } from "@/lib/marketplace/store";

export type MarketplaceNotificationItem = {
  id: string; kind: "rfq" | "quote" | "message"; title: string; subtitle: string; createdAt: string; href: string;
};

export const GET = withMarketplaceAuth({ requireSession: true, loadVendor: false }, async ({ session }) => {
  try {
    const emailLower = session!.email.trim().toLowerCase();
    const [openInquiriesCount, recentInquiries, recentQuotesOnMine, recentMessages, inAppNotifications, pref] =
      await Promise.all([
        prisma.marketplaceInquiry.count({ where: { emailVerified: true, status: { in: ["OPEN", "QUOTED"] } } }),
        prisma.marketplaceInquiry.findMany({
          where: { emailVerified: true, status: { in: ["OPEN", "QUOTED"] } },
          orderBy: { createdAt: "desc" }, take: 4,
          select: { id: true, referenceCode: true, originCity: true, originCountry: true, destinationCity: true, destinationCountry: true, serviceMode: true, createdAt: true },
        }),
        prisma.marketplaceQuote.findMany({
          where: { inquiry: { emailVerified: true, customerUserId: session!.userId } },
          orderBy: { createdAt: "desc" }, take: 4,
          include: { vendor: { select: { companyName: true } }, inquiry: { select: { id: true, referenceCode: true } } },
        }),
        prisma.marketplaceMessage.findMany({
          where: { inquiry: { emailVerified: true } }, orderBy: { createdAt: "desc" }, take: 3,
          include: { inquiry: { select: { id: true, referenceCode: true } } },
        }),
        prisma.marketplaceNotification.findMany({ where: { recipientEmail: emailLower }, orderBy: { createdAt: "desc" }, take: 15 }),
        prisma.marketplaceNotificationPreference.findUnique({ where: { email: emailLower } }),
      ]);

    const items: MarketplaceNotificationItem[] = [
      ...recentQuotesOnMine.map((q) => ({
        id: `quote-${q.id}`, kind: "quote" as const, title: `New Quote: ${q.currency} ${q.price.toLocaleString()}`,
        subtitle: `${q.vendor.companyName} quoted on ${q.inquiry.referenceCode}`, createdAt: q.createdAt.toISOString(), href: `/marketplace?inquiryId=${q.inquiry.id}`,
      })),
      ...recentMessages.map((m) => ({
        id: `msg-${m.id}`, kind: "message" as const, title: `${m.senderName} posted on ${m.inquiry.referenceCode}`,
        subtitle: m.message.length > 72 ? `${m.message.slice(0, 69)}...` : m.message, createdAt: m.createdAt.toISOString(), href: `/marketplace?inquiryId=${m.inquiry.id}`,
      })),
      ...recentInquiries.map((inq) => ({
        id: `rfq-${inq.id}`, kind: "rfq" as const, title: `${inq.referenceCode}: ${inq.originCity} → ${inq.destinationCity}`,
        subtitle: `${inq.originCountry} to ${inq.destinationCountry} (${inq.serviceMode.replace(/_/g, " ")})`, createdAt: inq.createdAt.toISOString(), href: `/marketplace?inquiryId=${inq.id}`,
      })),
    ].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()).slice(0, 6);

    return ok({
      unreadCount: openInquiriesCount,
      inAppUnreadCount: inAppNotifications.filter((n) => !n.isRead).length,
      openInquiriesCount,
      quotesReceivedCount: recentQuotesOnMine.length,
      items,
      inAppNotifications: inAppNotifications.map(({ id, inquiryId, vendorId, quoteId, category, title, body, actionUrl, isRead, createdAt }) => ({
        id, inquiryId, vendorId, quoteId, category, title, body, actionUrl, isRead, createdAt: createdAt.toISOString(),
      })),
      preferences: pref
        ? { email: pref.email, whatsappNumber: pref.whatsappNumber, emailEnabled: pref.emailEnabled, whatsappEnabled: pref.whatsappEnabled, inAppEnabled: pref.inAppEnabled, rfqUpdates: pref.rfqUpdates, quoteUpdates: pref.quoteUpdates, messageUpdates: pref.messageUpdates }
        : { email: emailLower, whatsappNumber: null, emailEnabled: true, whatsappEnabled: true, inAppEnabled: true, rfqUpdates: true, quoteUpdates: true, messageUpdates: true },
    });
  } catch (error) {
    console.error("GET /api/marketplace/notifications error:", error);
    return ok({ unreadCount: 0, inAppUnreadCount: 0, openInquiriesCount: 0, quotesReceivedCount: 0, items: [], inAppNotifications: [], preferences: null });
  }
});

const patchNotificationSchema = z.object({
  markAllRead: z.boolean().optional(),
  notificationId: z.coerce.number().int().positive().optional(),
  preferences: z.object({
    whatsappNumber: z.string().trim().max(40).nullable().optional(),
    emailEnabled: z.boolean().optional(),
    whatsappEnabled: z.boolean().optional(),
    inAppEnabled: z.boolean().optional(),
    rfqUpdates: z.boolean().optional(),
    quoteUpdates: z.boolean().optional(),
    messageUpdates: z.boolean().optional(),
  }).optional(),
});

export const PATCH = withMarketplaceAuth(
  { requireSession: true, loadVendor: false, errorMessage: "Unable to update notification settings." },
  async ({ req, session }) => {
    if (!session?.email) return fail("Unauthorized", 401);
    const parsed = await parseMarketplaceBody(req, patchNotificationSchema, "Invalid notification request.");
    if (parsed.error) return parsed.error;

    const emailLower = session.email.trim().toLowerCase();
    const { markAllRead, notificationId, preferences: p } = parsed.data;

    if (markAllRead || notificationId) {
      await prisma.marketplaceNotification.updateMany({
        where: markAllRead ? { recipientEmail: emailLower, isRead: false } : { id: notificationId, recipientEmail: emailLower },
        data: { isRead: true },
      });
    }

    if (p) {
      const update = Object.fromEntries(
        Object.entries(p).filter(([, v]) => v !== undefined).map(([k, v]) => [k, k === "whatsappNumber" ? (v || null) : v])
      );
      await prisma.marketplaceNotificationPreference.upsert({
        where: { email: emailLower },
        update,
        create: {
          email: emailLower, whatsappNumber: p.whatsappNumber || null,
          emailEnabled: p.emailEnabled ?? true, whatsappEnabled: p.whatsappEnabled ?? true,
          inAppEnabled: p.inAppEnabled ?? true, rfqUpdates: p.rfqUpdates ?? true,
          quoteUpdates: p.quoteUpdates ?? true, messageUpdates: p.messageUpdates ?? true,
        },
      });
    }

    return ok({ success: true });
  }
);
