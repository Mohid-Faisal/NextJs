import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { sendEmail } from "@/lib/email";
import { requireCronSecret } from "@/lib/auth/cronAuth";
import { isDemoOrg, getEffectiveExpiry } from "@/lib/saas/trialStatus";

export const dynamic = "force-dynamic";

type TrackingHistoryEntry = {
  status: string;
  timestamp: string;
};

function parseHistory(raw: unknown): TrackingHistoryEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (e): e is TrackingHistoryEntry =>
      e != null &&
      typeof e === "object" &&
      "status" in e &&
      typeof (e as TrackingHistoryEntry).status === "string" &&
      "timestamp" in e &&
      typeof (e as TrackingHistoryEntry).timestamp === "string"
  );
}

export async function GET(request: NextRequest) {
  try {
    console.log("🕐 Cron job: Starting subscription expiration check...");

    // SECURITY: mandatory secret check — this job sends bulk emails.
    const denied = requireCronSecret(request);
    if (denied) return denied;

    // Define target range: exactly 3 days from now (in UTC)
    const targetStart = new Date();
    targetStart.setDate(targetStart.getDate() + 3);
    targetStart.setUTCHours(0, 0, 0, 0);

    const targetEnd = new Date(targetStart);
    targetEnd.setUTCHours(23, 59, 59, 999);

    console.log(`📅 Checking for subscriptions expiring between: ${targetStart.toISOString()} and ${targetEnd.toISOString()}`);

    const now = new Date();
    const nowMs = now.getTime();
    const yesterdayMs = nowMs - 24 * 60 * 60 * 1000;
    const appUrl = process.env.NEXT_PUBLIC_APP_URL || "https://psswwe.com";

    const escapeHtml = (value: string) =>
      value
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");

    // Query all active/trialing subscriptions (excluding super admin org ID 1)
    // and evaluate using getEffectiveExpiry so legacy 14-day trial records are
    // handled identically to the SaaS dashboard.
    const candidateSubscriptions = await prisma.subscription.findMany({
      where: {
        organizationId: { not: 1 },
        status: { in: ["active", "trialing"] },
      },
      include: {
        organization: {
          include: {
            members: {
              orderBy: { id: "asc" },
              include: { user: true },
            },
          },
        },
        plan: true,
      },
    });

    const expiringIn3Days = candidateSubscriptions.filter((sub) => {
      if (isDemoOrg(sub.organization)) return false;
      const effectiveExpiry = getEffectiveExpiry({
        id: sub.organizationId,
        name: sub.organization.name,
        slug: sub.organization.slug,
        status: sub.organization.status,
        createdAt: sub.organization.createdAt,
        subscriptionStatus: sub.status,
        trialEndsAt: sub.trialEndsAt,
        currentPeriodEnd: sub.currentPeriodEnd,
        plan: sub.plan,
      });
      if (!effectiveExpiry) return false;
      const ms = effectiveExpiry.getTime();
      return ms >= targetStart.getTime() && ms <= targetEnd.getTime();
    });

    console.log(`📊 Found ${expiringIn3Days.length} subscriptions expiring in 3 days.`);

    const results = [];

    for (const sub of expiringIn3Days) {
      const isTrial = sub.status === "trialing";
      const expirationDate = getEffectiveExpiry({
        id: sub.organizationId,
        name: sub.organization.name,
        slug: sub.organization.slug,
        status: sub.organization.status,
        createdAt: sub.organization.createdAt,
        subscriptionStatus: sub.status,
        trialEndsAt: sub.trialEndsAt,
        currentPeriodEnd: sub.currentPeriodEnd,
        plan: sub.plan,
      });
      const formattedDate = expirationDate
        ? expirationDate.toLocaleDateString("en-US", {
            weekday: "long",
            year: "numeric",
            month: "long",
            day: "numeric",
          })
        : "in 3 days";

      const emailsSent = [];

      for (const member of sub.organization.members) {
        if (member.user && member.user.email && member.user.isApproved) {
          const heading = isTrial
            ? "Your Free Trial Ends in 3 Days"
            : "Your Subscription is Expiring in 3 Days";
          const subject = isTrial
            ? `Reminder: Your ${sub.plan.name} Ends in 3 Days - ${sub.organization.name}`
            : `Action Required: Your ${sub.plan.name} Plan is Expiring in 3 Days - ${sub.organization.name}`;
          const bodyIntro = isTrial
            ? `This is a friendly reminder that your free trial (<strong>${escapeHtml(sub.plan.name)}</strong>) for <strong>${escapeHtml(sub.organization.name)}</strong> ends on <strong>${escapeHtml(formattedDate)}</strong>.`
            : `This is a friendly reminder that your subscription to the <strong>${escapeHtml(sub.plan.name)}</strong> plan for your organization <strong>${escapeHtml(sub.organization.name)}</strong> is set to expire on <strong>${escapeHtml(formattedDate)}</strong>.`;
          const bodyAction = isTrial
            ? `Choose a plan before your trial ends to keep creating shipments, invoices, and tracking updates without interruption. All your data will stay safely preserved.`
            : `To ensure uninterrupted access to your courier operations, shipments, and customer tracking portals, please renew or update your subscription plan before the expiration date.`;

          const emailBody = `
            <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; color: #333; line-height: 1.6; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.05);">
              <div style="background-color: #f8fafc; text-align: center; padding: 24px; border-bottom: 1px solid #e2e8f0;">
                <img src="https://psswwe.com/logo_final.png" alt="PSSWWE" style="max-height: 50px; display: inline-block;" />
              </div>

              <div style="padding: 32px 24px;">
                <h2 style="color: #0284c7; margin-top: 0; font-size: 20px; font-weight: 700;">${heading}</h2>

                <p>Hello ${escapeHtml(member.user.name)},</p>

                <p>${bodyIntro}</p>

                <p>${bodyAction}</p>

                <div style="text-align: center; margin: 36px 0;">
                  <a href="${appUrl}/dashboard/settings/billing"
                     style="background-color: #0284c7; color: white; padding: 12px 28px; text-decoration: none; border-radius: 8px; font-weight: bold; display: inline-block; box-shadow: 0 4px 6px rgba(2, 132, 199, 0.2);">
                    ${isTrial ? "Choose Plan & Upgrade" : "Manage Subscription & Billing"}
                  </a>
                </div>

                <p style="color: #64748b; font-size: 14px; margin-bottom: 0;">
                  ${isTrial
                    ? "Need help choosing the right plan? Reply to this email or contact us at support@psswwe.com."
                    : "If you have already renewed or set up automatic billing with an administrator, you can safely ignore this reminder."}
                </p>
              </div>

              <div style="background-color: #f8fafc; border-top: 1px solid #e2e8f0; padding: 16px; text-align: center;">
                <p style="color: #94a3b8; font-size: 11px; margin: 0;">
                  © ${new Date().getFullYear()} Proxima Smart Solutions (PSS). All rights reserved.
                </p>
              </div>
            </div>
          `;

          try {
            await sendEmail({
              to: member.user.email,
              subject,
              html: emailBody,
            });
            emailsSent.push(member.user.email);
          } catch (mailErr) {
            console.error(`Failed to send reminder email to ${member.user.email}:`, mailErr);
          }
        }
      }

      results.push({
        organizationId: sub.organizationId,
        organizationName: sub.organization.name,
        planName: sub.plan.name,
        expirationDate: expirationDate?.toISOString(),
        emailsSent,
      });
    }

    // Query trials that expired within the last 24 hours (using effective expiry)
    // and notify BOTH the organization's owner/members AND Super Admins.
    const filteredExpiredTrials = candidateSubscriptions
      .filter((sub) => {
        if (sub.status !== "trialing" || isDemoOrg(sub.organization)) return false;
        const effectiveExpiry = getEffectiveExpiry({
          id: sub.organizationId,
          name: sub.organization.name,
          slug: sub.organization.slug,
          status: sub.organization.status,
          createdAt: sub.organization.createdAt,
          subscriptionStatus: sub.status,
          trialEndsAt: sub.trialEndsAt,
          currentPeriodEnd: sub.currentPeriodEnd,
          plan: sub.plan,
        });
        if (!effectiveExpiry) return false;
        const ms = effectiveExpiry.getTime();
        return ms >= yesterdayMs && ms < nowMs;
      })
      .map((sub) => ({
        sub,
        effectiveExpiry: getEffectiveExpiry({
          id: sub.organizationId,
          name: sub.organization.name,
          slug: sub.organization.slug,
          status: sub.organization.status,
          createdAt: sub.organization.createdAt,
          subscriptionStatus: sub.status,
          trialEndsAt: sub.trialEndsAt,
          currentPeriodEnd: sub.currentPeriodEnd,
          plan: sub.plan,
        }),
      }));

    const expiredOrgEmailsSent: string[] = [];
    for (const { sub, effectiveExpiry } of filteredExpiredTrials) {
      const endedLabel = effectiveExpiry
        ? effectiveExpiry.toLocaleDateString("en-US", {
            weekday: "long",
            year: "numeric",
            month: "long",
            day: "numeric",
          })
        : "today";

      for (const member of sub.organization.members) {
        if (!member.user?.email || !member.user.isApproved) continue;
        const html = `
          <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; color: #333; line-height: 1.6; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden;">
            <div style="background-color: #f8fafc; text-align: center; padding: 24px; border-bottom: 1px solid #e2e8f0;">
              <img src="https://psswwe.com/logo_final.png" alt="PSSWWE" style="max-height: 50px; display: inline-block;" />
            </div>
            <div style="padding: 32px 24px;">
              <h2 style="color: #be123c; margin-top: 0; font-size: 20px; font-weight: 700;">Your Free Trial Has Ended</h2>
              <p>Hello ${escapeHtml(member.user.name)},</p>
              <p>Your free trial for <strong>${escapeHtml(sub.organization.name)}</strong> ended on <strong>${escapeHtml(endedLabel)}</strong>.</p>
              <p><strong>Don&apos;t worry — all your shipments, customers, invoices, and accounting data are safely preserved.</strong> Creating or editing records is paused until you select a paid subscription plan.</p>
              <div style="text-align: center; margin: 32px 0;">
                <a href="${appUrl}/dashboard/settings/billing"
                   style="background-color: #4f46e5; color: white; padding: 12px 28px; text-decoration: none; border-radius: 8px; font-weight: bold; display: inline-block;">
                  Choose a Plan &amp; Upgrade
                </a>
              </div>
              <p style="color: #64748b; font-size: 14px; margin-bottom: 0;">
                Need a few extra days to finish evaluating or help choosing a plan? Reply to this email or contact <a href="mailto:support@psswwe.com" style="color: #0284c7;">support@psswwe.com</a>.
              </p>
            </div>
            <div style="background-color: #f8fafc; border-top: 1px solid #e2e8f0; padding: 16px; text-align: center;">
              <p style="color: #94a3b8; font-size: 11px; margin: 0;">
                © ${new Date().getFullYear()} Proxima Smart Solutions (PSS). All rights reserved.
              </p>
            </div>
          </div>
        `;
        try {
          await sendEmail({
            to: member.user.email,
            subject: `Your Free Trial Has Ended — Upgrade to Continue (${sub.organization.name})`,
            html,
          });
          expiredOrgEmailsSent.push(member.user.email);
        } catch (mailErr) {
          console.error(`Failed to notify expired trial user ${member.user.email}:`, mailErr);
        }
      }
    }

    const adminEmailsSent: string[] = [];

    if (filteredExpiredTrials.length > 0) {
      const superAdmins = await prisma.user.findMany({
        where: {
          platformRole: "SUPER_ADMIN",
          isApproved: true,
        },
        select: { name: true, email: true },
      });

      const rowsHtml = filteredExpiredTrials
        .map(({ sub, effectiveExpiry }) => {
          const owner =
            sub.organization.members.find((m) => m.role?.toUpperCase() === "OWNER") ??
            sub.organization.members.find((m) => m.role?.toUpperCase() === "ADMIN") ??
            sub.organization.members[0];
          const endedLabel = effectiveExpiry
            ? effectiveExpiry.toLocaleDateString("en-US", {
                year: "numeric",
                month: "short",
                day: "numeric",
              })
            : "Recently";
          return `
            <tr>
              <td style="padding: 8px 12px; border-bottom: 1px solid #e2e8f0; font-weight: 600;">${escapeHtml(sub.organization.name)}</td>
              <td style="padding: 8px 12px; border-bottom: 1px solid #e2e8f0;">${escapeHtml(owner?.user?.email || "—")}</td>
              <td style="padding: 8px 12px; border-bottom: 1px solid #e2e8f0;">${escapeHtml(sub.plan?.name || "Free Trial")}</td>
              <td style="padding: 8px 12px; border-bottom: 1px solid #e2e8f0; color: #e11d48; font-weight: 600;">${escapeHtml(endedLabel)}</td>
            </tr>
          `;
        })
        .join("");

      const adminHtml = `
        <div style="font-family: Arial, sans-serif; max-width: 640px; margin: 0 auto; color: #333; line-height: 1.5; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden;">
          <div style="background-color: #fff1f2; padding: 20px 24px; border-bottom: 1px solid #fecdd3;">
            <h2 style="color: #be123c; margin: 0; font-size: 18px;">
              ${filteredExpiredTrials.length} SaaS Trial${filteredExpiredTrials.length === 1 ? "" : "s"} Expired
            </h2>
          </div>
          <div style="padding: 24px;">
            <p style="margin-top: 0;">The following tenant trial${filteredExpiredTrials.length === 1 ? " has" : "s have"} expired in the last 24 hours. Write actions are automatically blocked until they upgrade or are extended.</p>
            <table style="width: 100%; border-collapse: collapse; font-size: 13px; margin: 16px 0;">
              <thead>
                <tr style="background-color: #f8fafc; text-align: left;">
                  <th style="padding: 8px 12px; border-bottom: 1px solid #cbd5e1;">Organization</th>
                  <th style="padding: 8px 12px; border-bottom: 1px solid #cbd5e1;">Owner Email</th>
                  <th style="padding: 8px 12px; border-bottom: 1px solid #cbd5e1;">Plan</th>
                  <th style="padding: 8px 12px; border-bottom: 1px solid #cbd5e1;">Ended</th>
                </tr>
              </thead>
              <tbody>${rowsHtml}</tbody>
            </table>
            <div style="text-align: center; margin: 28px 0 8px;">
              <a href="${appUrl}/dashboard/saas/subscriptions?status=expired"
                 style="background-color: #e11d48; color: white; padding: 11px 24px; text-decoration: none; border-radius: 8px; font-weight: bold; display: inline-block;">
                Review Expired Trials
              </a>
            </div>
          </div>
        </div>
      `;

      for (const admin of superAdmins) {
        if (!admin.email) continue;
        try {
          await sendEmail({
            to: admin.email,
            subject: `[SaaS Admin] ${filteredExpiredTrials.length} Trial${filteredExpiredTrials.length === 1 ? "" : "s"} Expired`,
            html: adminHtml,
          });
          adminEmailsSent.push(admin.email);
        } catch (mailErr) {
          console.error(`Failed to notify super admin ${admin.email}:`, mailErr);
        }
      }
    }

    return NextResponse.json({
      success: true,
      processedCount: expiringIn3Days.length,
      results,
      expiredTrialsNotifiedCount: filteredExpiredTrials.length,
      expiredOrgEmailsSent,
      adminEmailsSent,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    console.error("Subscription reminder cron error:", error);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 }
    );
  }
}
