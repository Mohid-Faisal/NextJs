import { prisma } from "@/lib/prisma";
import { audit } from "@/lib/audit";
import { ok, withMarketplaceAuth } from "@/lib/api/handler";
import { escapeHtml, invalidateMarketplaceCache, sendMarketplaceNotification } from "@/lib/marketplace/store";
import { getMarketplaceBotStatus, runMarketplaceInquiryBot, setMarketplaceBotEnabled } from "@/lib/marketplace/bot";
import { absoluteUrl } from "@/lib/seo";

export const GET = withMarketplaceAuth(
  { loadVendor: false, requireSuperAdmin: true, errorMessage: "Unable to load automation status." },
  async () => {
    const todayStr = new Date().toISOString().slice(0, 10);
    const [logs, openNoQuotes, expiringSoon, inactiveVendors, botStatus] = await Promise.all([
      prisma.auditLog.findMany({ where: { action: { startsWith: "marketplace." } }, orderBy: { createdAt: "desc" }, take: 25 }),
      prisma.marketplaceInquiry.count({ where: { emailVerified: true, status: "OPEN", quotes: { none: {} } } }),
      prisma.marketplaceInquiry.count({ where: { emailVerified: true, status: { in: ["OPEN", "QUOTED"] }, expiresAt: { lte: todayStr } } }),
      prisma.marketplaceVendor.findMany({
        where: { isActive: true, quotes: { none: {} } }, take: 20,
        select: { id: true, companyName: true, country: true, contactEmail: true, createdAt: true },
      }),
      getMarketplaceBotStatus(),
    ]);

    return ok({
      success: true, botStatus,
      summary: { openNoQuotes, expiringSoon, inactiveVendorCount: inactiveVendors.length },
      inactiveVendors,
      logs: logs.map(({ id, action, actorEmail, entityType, entityId, metadata, createdAt }) => ({
        id: String(id), action, actorEmail, entityType, entityId, metadata, createdAt: createdAt.toISOString(),
      })),
    });
  }
);

export const POST = withMarketplaceAuth(
  { loadVendor: false, requireSuperAdmin: true, errorMessage: "Automation sweep failed." },
  async ({ req, session }) => {
    const actor = { userId: session!.userId, email: session!.email, organizationId: session!.organizationId ?? null };
    const body = (await req.json().catch(() => ({}))) as { action?: string; enabled?: boolean };

    if (body.action === "toggle_bot") {
      const botStatus = await setMarketplaceBotEnabled(Boolean(body.enabled));
      await audit(actor, req, "marketplace.bot.toggle", "Marketplace", null, { enabled: botStatus.enabled });
      return ok({ success: true, botStatus });
    }
    if (body.action === "run_bot") {
      const result = await runMarketplaceInquiryBot({ force: true });
      invalidateMarketplaceCache();
      const botStatus = await getMarketplaceBotStatus();
      await audit(actor, req, "marketplace.bot.run", "Marketplace", null, result);
      return ok({ success: true, ...result, botStatus });
    }

    const todayStr = new Date().toISOString().slice(0, 10);
    const marketplaceUrl = absoluteUrl("/marketplace");
    const [expiredCandidates, quotedPending, inactiveVendors] = await Promise.all([
      prisma.marketplaceInquiry.findMany({ where: { emailVerified: true, status: { in: ["OPEN", "QUOTED"] }, expiresAt: { lt: todayStr, not: "" } }, take: 25 }),
      prisma.marketplaceInquiry.findMany({ where: { emailVerified: true, status: "QUOTED" }, include: { _count: { select: { quotes: true } } }, take: 10 }),
      prisma.marketplaceVendor.findMany({ where: { isActive: true, quotes: { none: {} } }, take: 15, select: { id: true, companyName: true, contactEmail: true } }),
    ]);

    await Promise.all([
      ...(expiredCandidates.length > 0
        ? [
            prisma.marketplaceInquiry.updateMany({
              where: { id: { in: expiredCandidates.map((i) => i.id) } },
              data: { status: "EXPIRED" },
            }),
            ...expiredCandidates.map((inq) =>
              sendMarketplaceNotification({
                to: inq.customerEmail, subject: `RFQ Expired: ${inq.referenceCode}`,
                html: `<p>Your shipping inquiry <strong>${escapeHtml(inq.referenceCode)}</strong> reached its expiry date (${escapeHtml(inq.expiresAt || "")}). <a href="${marketplaceUrl}">Duplicate or republish on PSS Marketplace</a>.</p>`,
                text: `RFQ ${inq.referenceCode} expired on ${inq.expiresAt}. Republish at ${marketplaceUrl}`,
              })
            ),
          ]
        : []),
      ...quotedPending.map((inq) =>
        sendMarketplaceNotification({
          to: inq.customerEmail, subject: `Reminder: ${inq._count.quotes} quote(s) waiting for ${inq.referenceCode}`,
          html: `<p>You have <strong>${inq._count.quotes}</strong> competitive quote(s) for <strong>${escapeHtml(inq.referenceCode)}</strong> (${escapeHtml(inq.originCity)} → ${escapeHtml(inq.destinationCity)}). <a href="${marketplaceUrl}?rfqId=${inq.id}&rfqToken=${encodeURIComponent(inq.accessToken)}">Compare &amp; Accept Quote</a>.</p>`,
          text: `Reminder: ${inq._count.quotes} quotes waiting on ${inq.referenceCode}. Review at ${marketplaceUrl}`,
        })
      ),
    ]);
    if (expiredCandidates.length > 0) invalidateMarketplaceCache();

    const summary = {
      expiredUpdated: expiredCandidates.length,
      followUpRemindersSent: quotedPending.length,
      inactiveVendorsDetected: inactiveVendors.length,
    };
    await audit(actor, req, "marketplace.automation.run", "Marketplace", null, summary);
    return ok({ success: true, ...summary });
  }
);
