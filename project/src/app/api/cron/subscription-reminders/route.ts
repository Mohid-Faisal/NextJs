import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { sendEmail } from "@/lib/email";
import { requireCronSecret } from "@/lib/auth/cronAuth";
import { isDemoOrg } from "@/lib/saas/trialStatus";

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

    // Query active/trialing subscriptions expiring in exactly 3 days
    // Exclude super admin (ID 1)
    const subscriptions = await prisma.subscription.findMany({
      where: {
        organizationId: { not: 1 },
        status: { in: ["active", "trialing"] },
        OR: [
          {
            status: "trialing",
            trialEndsAt: {
              gte: targetStart,
              lte: targetEnd
            }
          },
          {
            status: "active",
            currentPeriodEnd: {
              gte: targetStart,
              lte: targetEnd
            }
          }
        ]
      },
      include: {
        organization: true,
        plan: true
      }
    });

    console.log(`📊 Found ${subscriptions.length} subscriptions expiring in 3 days.`);

    const results = [];

    for (const sub of subscriptions) {
      // Find all approved members/users for this organization
      const members = await prisma.organizationMember.findMany({
        where: {
          organizationId: sub.organizationId
        },
        include: {
          user: true
        }
      });

      const expirationDate = sub.status === "trialing" ? sub.trialEndsAt : sub.currentPeriodEnd;
      const formattedDate = expirationDate
        ? new Date(expirationDate).toLocaleDateString("en-US", {
            weekday: "long",
            year: "numeric",
            month: "long",
            day: "numeric"
          })
        : "in 3 days";

      const emailsSent = [];

      for (const member of members) {
        if (member.user && member.user.email && member.user.isApproved) {
          const emailBody = `
            <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; color: #333; line-height: 1.6; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.05);">
              <div style="background-color: #f8fafc; text-align: center; padding: 24px; border-bottom: 1px solid #e2e8f0;">
                <img src="https://psswwe.com/logo_final.png" alt="PSSWWE" style="max-height: 50px; display: inline-block;" />
              </div>
              
              <div style="padding: 32px 24px;">
                <h2 style="color: #0284c7; margin-top: 0; font-size: 20px; font-weight: 700;">Your Subscription is Expiring in 3 Days</h2>
                
                <p>Hello ${member.user.name},</p>
                
                <p>This is a friendly reminder that your subscription to the <strong>${sub.plan.name}</strong> plan for your organization <strong>${sub.organization.name}</strong> is set to expire on <strong>${formattedDate}</strong>.</p>
                
                <p>To ensure uninterrupted access to your courier operations, shipments, and customer tracking portals, please renew or update your subscription plan before the expiration date.</p>
                
                <div style="text-align: center; margin: 36px 0;">
                  <a href="${process.env.NEXT_PUBLIC_APP_URL || "https://psswwe.com"}/dashboard/settings/billing" 
                     style="background-color: #0284c7; color: white; padding: 12px 28px; text-decoration: none; border-radius: 8px; font-weight: bold; display: inline-block; box-shadow: 0 4px 6px rgba(2, 132, 199, 0.2);">
                    Manage Subscription & Billing
                  </a>
                </div>
                
                <p style="color: #64748b; font-size: 14px; margin-bottom: 0;">
                  If you have already renewed or set up automatic billing with an administrator, you can safely ignore this reminder.
                </p>
              </div>
              
              <div style="background-color: #f8fafc; border-top: 1px solid #e2e8f0; padding: 16px; text-align: center;">
                <p style="color: #94a3b8; font-size: 11px; margin: 0;">
                  © ${new Date().getFullYear()} PSSWWE. All rights reserved.
                </p>
              </div>
            </div>
          `;

          try {
            await sendEmail({
              to: member.user.email,
              subject: `Action Required: Your ${sub.plan.name} Plan is Expiring in 3 Days - ${sub.organization.name}`,
              html: emailBody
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
        emailsSent
      });
    }

    // Query trials that expired within the last 24 hours and notify Super Admins
    const now = new Date();
    const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    const newlyExpiredTrialSubs = await prisma.subscription.findMany({
      where: {
        organizationId: { not: 1 },
        status: "trialing",
        trialEndsAt: {
          gte: yesterday,
          lt: now,
        },
      },
      include: {
        organization: {
          include: {
            members: {
              orderBy: { id: "asc" },
              include: { user: { select: { name: true, email: true } } },
            },
          },
        },
        plan: true,
      },
    });

    const filteredExpiredTrials = newlyExpiredTrialSubs.filter(
      (sub) => !isDemoOrg(sub.organization)
    );
    const adminEmailsSent: string[] = [];

    if (filteredExpiredTrials.length > 0) {
      const superAdmins = await prisma.user.findMany({
        where: {
          platformRole: "SUPER_ADMIN",
          isApproved: true,
        },
        select: { name: true, email: true },
      });

      const escapeHtml = (value: string) =>
        value
          .replace(/&/g, "&amp;")
          .replace(/</g, "&lt;")
          .replace(/>/g, "&gt;")
          .replace(/"/g, "&quot;")
          .replace(/'/g, "&#39;");

      const appUrl = process.env.NEXT_PUBLIC_APP_URL || "https://psswwe.com";
      const rowsHtml = filteredExpiredTrials
        .map((sub) => {
          const owner =
            sub.organization.members.find((m) => m.role?.toUpperCase() === "OWNER") ??
            sub.organization.members.find((m) => m.role?.toUpperCase() === "ADMIN") ??
            sub.organization.members[0];
          const endedLabel = sub.trialEndsAt
            ? new Date(sub.trialEndsAt).toLocaleDateString("en-US", {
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
      processedCount: subscriptions.length,
      results,
      expiredTrialsNotifiedCount: filteredExpiredTrials.length,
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
