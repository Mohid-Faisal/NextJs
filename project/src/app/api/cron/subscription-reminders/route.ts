import { prisma } from "@/lib/prisma";
import { createHandler, ok } from "@/lib/api/handler";
import { escapeHtml } from "@/lib/core/format";
import { renderBrandedEmail, sendEmail } from "@/lib/email";
import { getEffectiveExpiry, isDemoOrg } from "@/lib/planPricing";

export const dynamic = "force-dynamic";

const fmtDate = (d: Date | null, fallback: string, long = true) =>
  d ? d.toLocaleDateString("en-US", long ? { weekday: "long", year: "numeric", month: "long", day: "numeric" } : { year: "numeric", month: "short", day: "numeric" }) : fallback;

async function notifyMembers(
  members: Array<{ user: { email: string | null; name: string; isApproved: boolean } | null }>,
  subject: string,
  buildHtml: (name: string) => string
): Promise<string[]> {
  const sent: string[] = [];
  for (const m of members) {
    if (!m.user?.email || !m.user.isApproved) continue;
    try {
      await sendEmail({ to: m.user.email, subject, html: buildHtml(m.user.name) });
      sent.push(m.user.email);
    } catch (err) {
      console.error(`Failed to send subscription email to ${m.user.email}:`, err);
    }
  }
  return sent;
}

export const GET = createHandler({ auth: "cron" }, async () => {
  const targetStart = new Date();
  targetStart.setDate(targetStart.getDate() + 3);
  targetStart.setUTCHours(0, 0, 0, 0);
  const targetEnd = new Date(targetStart);
  targetEnd.setUTCHours(23, 59, 59, 999);

  const nowMs = Date.now();
  const yesterdayMs = nowMs - 24 * 60 * 60 * 1000;
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || "https://psswwe.com";
  const footerNote = `© ${new Date().getFullYear()} Proxima Smart Solutions (PSS). All rights reserved.`;

  const candidates = await prisma.subscription.findMany({
    where: { organizationId: { not: 1 }, status: { in: ["active", "trialing"] } },
    include: { organization: { include: { members: { orderBy: { id: "asc" }, include: { user: true } } } }, plan: true },
  });

  const evaluated = candidates
    .filter((sub) => !isDemoOrg(sub.organization))
    .map((sub) => ({
      sub,
      expiry: getEffectiveExpiry({
        id: sub.organizationId, name: sub.organization.name, slug: sub.organization.slug,
        status: sub.organization.status, createdAt: sub.organization.createdAt,
        subscriptionStatus: sub.status, trialEndsAt: sub.trialEndsAt, currentPeriodEnd: sub.currentPeriodEnd, plan: sub.plan,
      }),
    }));

  const expiringIn3Days = evaluated.filter(({ expiry }) => expiry && expiry.getTime() >= targetStart.getTime() && expiry.getTime() <= targetEnd.getTime());
  const expiredTrials = evaluated.filter(({ sub, expiry }) => sub.status === "trialing" && expiry && expiry.getTime() >= yesterdayMs && expiry.getTime() < nowMs);

  const results = [];
  for (const { sub, expiry } of expiringIn3Days) {
    const isTrial = sub.status === "trialing";
    const dateLabel = fmtDate(expiry, "in 3 days");
    const emailsSent = await notifyMembers(
      sub.organization.members,
      isTrial
        ? `Reminder: Your ${sub.plan.name} Ends in 3 Days - ${sub.organization.name}`
        : `Action Required: Your ${sub.plan.name} Plan is Expiring in 3 Days - ${sub.organization.name}`,
      (name) =>
        renderBrandedEmail({
          bannerTitle: isTrial ? "Your Free Trial Ends in 3 Days" : "Your Subscription is Expiring in 3 Days",
          headerBg: "linear-gradient(135deg,#0284c7,#0369a1)",
          body: `<p>Hello ${escapeHtml(name)},</p><p>${isTrial ? `This is a friendly reminder that your free trial (<strong>${escapeHtml(sub.plan.name)}</strong>) for <strong>${escapeHtml(sub.organization.name)}</strong> ends on <strong>${escapeHtml(dateLabel)}</strong>.` : `This is a friendly reminder that your subscription to the <strong>${escapeHtml(sub.plan.name)}</strong> plan for your organization <strong>${escapeHtml(sub.organization.name)}</strong> is set to expire on <strong>${escapeHtml(dateLabel)}</strong>.`}</p><p>${isTrial ? "Choose a plan before your trial ends to keep creating shipments, invoices, and tracking updates without interruption. All your data will stay safely preserved." : "To ensure uninterrupted access to your courier operations, shipments, and customer tracking portals, please renew or update your subscription plan before the expiration date."}</p><p style="color:#64748b;font-size:14px;">${isTrial ? "Need help choosing the right plan? Reply to this email or contact us at support@psswwe.com." : "If you have already renewed or set up automatic billing with an administrator, you can safely ignore this reminder."}</p>`,
          ctaLabel: isTrial ? "Choose Plan & Upgrade" : "Manage Subscription & Billing",
          ctaHref: `${appUrl}/dashboard/settings/billing`,
          ctaBg: "#0284c7",
          footerNote,
        })
    );
    results.push({ organizationId: sub.organizationId, organizationName: sub.organization.name, planName: sub.plan.name, expirationDate: expiry?.toISOString(), emailsSent });
  }

  const expiredOrgEmailsSent: string[] = [];
  for (const { sub, expiry } of expiredTrials) {
    const endedLabel = fmtDate(expiry, "today");
    const sent = await notifyMembers(
      sub.organization.members,
      `Your Free Trial Has Ended — Upgrade to Continue (${sub.organization.name})`,
      (name) =>
        renderBrandedEmail({
          bannerTitle: "Your Free Trial Has Ended",
          headerBg: "linear-gradient(135deg,#be123c,#9f1239)",
          body: `<p>Hello ${escapeHtml(name)},</p><p>Your free trial for <strong>${escapeHtml(sub.organization.name)}</strong> ended on <strong>${escapeHtml(endedLabel)}</strong>.</p><p><strong>Don&apos;t worry — all your shipments, customers, invoices, and accounting data are safely preserved.</strong> Creating or editing records is paused until you select a paid subscription plan.</p><p style="color:#64748b;font-size:14px;">Need a few extra days to finish evaluating or help choosing a plan? Reply to this email or contact <a href="mailto:support@psswwe.com" style="color:#0284c7;">support@psswwe.com</a>.</p>`,
          ctaLabel: "Choose a Plan & Upgrade",
          ctaHref: `${appUrl}/dashboard/settings/billing`,
          ctaBg: "#4f46e5",
          footerNote,
        })
    );
    expiredOrgEmailsSent.push(...sent);
  }

  const adminEmailsSent: string[] = [];
  if (expiredTrials.length > 0) {
    const superAdmins = await prisma.user.findMany({ where: { platformRole: "SUPER_ADMIN", isApproved: true }, select: { email: true } });
    const plural = expiredTrials.length === 1 ? "" : "s";
    const rowsHtml = expiredTrials.map(({ sub, expiry }) => {
      const owner = sub.organization.members.find((m) => m.role?.toUpperCase() === "OWNER") ?? sub.organization.members.find((m) => m.role?.toUpperCase() === "ADMIN") ?? sub.organization.members[0];
      return `<tr><td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;font-weight:600;">${escapeHtml(sub.organization.name)}</td><td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;">${escapeHtml(owner?.user?.email || "—")}</td><td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;">${escapeHtml(sub.plan?.name || "Free Trial")}</td><td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;color:#e11d48;font-weight:600;">${escapeHtml(fmtDate(expiry, "Recently", false))}</td></tr>`;
    }).join("");
    const adminHtml = renderBrandedEmail({
      bannerTitle: `${expiredTrials.length} SaaS Trial${plural} Expired`,
      headerBg: "linear-gradient(135deg,#be123c,#e11d48)",
      body: `<p style="margin-top:0;">The following tenant trial${expiredTrials.length === 1 ? " has" : "s have"} expired in the last 24 hours. Write actions are automatically blocked until they upgrade or are extended.</p><table style="width:100%;border-collapse:collapse;font-size:13px;margin:16px 0;"><thead><tr style="background-color:#f8fafc;text-align:left;"><th style="padding:8px 12px;border-bottom:1px solid #cbd5e1;">Organization</th><th style="padding:8px 12px;border-bottom:1px solid #cbd5e1;">Owner Email</th><th style="padding:8px 12px;border-bottom:1px solid #cbd5e1;">Plan</th><th style="padding:8px 12px;border-bottom:1px solid #cbd5e1;">Ended</th></tr></thead><tbody>${rowsHtml}</tbody></table>`,
      ctaLabel: "Review Expired Trials",
      ctaHref: `${appUrl}/dashboard/saas/subscriptions?status=expired`,
      ctaBg: "#e11d48",
      footerNote,
    });
    for (const admin of superAdmins) {
      if (!admin.email) continue;
      try {
        await sendEmail({ to: admin.email, subject: `[SaaS Admin] ${expiredTrials.length} Trial${plural} Expired`, html: adminHtml });
        adminEmailsSent.push(admin.email);
      } catch (err) {
        console.error(`Failed to notify super admin ${admin.email}:`, err);
      }
    }
  }

  return ok({ success: true, processedCount: expiringIn3Days.length, results, expiredTrialsNotifiedCount: expiredTrials.length, expiredOrgEmailsSent, adminEmailsSent, timestamp: new Date().toISOString() });
});
