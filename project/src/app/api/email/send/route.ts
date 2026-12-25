import { prisma } from "@/lib/prisma";
import { createHandler, fail, ok } from "@/lib/api/handler";
import { escapeHtml } from "@/lib/core/format";
import { sendEmail } from "@/lib/email";
import { getClientIp, rateLimit, rateLimitResponse } from "@/lib/rateLimit";

export const POST = createHandler(
  { roles: ["OWNER", "ADMIN"] },
  async ({ req, orgId }) => {
    const limit = rateLimit(`email-send:${getClientIp(req)}:${orgId}`, 30, 60 * 60 * 1000);
    if (!limit.allowed) return rateLimitResponse(limit);

    const { recipients, subject, body } = await req.json();
    if (!Array.isArray(recipients) || recipients.length === 0) return fail("Recipients are required", 400);
    if (recipients.length > 200) return fail("Too many recipients (max 200)", 400);
    if (!subject?.trim()) return fail("Subject is required", 400);
    if (!body?.trim()) return fail("Email body is required", 400);

    const recipientIds = recipients
      .map((r: { id?: unknown }) => parseInt(String(r?.id), 10))
      .filter((n: number) => !isNaN(n));
    const recipientUsers = await prisma.user.findMany({
      where: { id: { in: recipientIds }, memberships: { some: { organizationId: orgId } } },
      select: { id: true, name: true, email: true, role: true, status: true },
    });
    if (recipientUsers.length === 0) return fail("No valid recipients found", 400);

    const results = await Promise.all(
      recipientUsers.map(async (user) => {
        try {
          const personalized = escapeHtml(String(body))
            .replace(/\{\{name\}\}/g, escapeHtml(user.name || "User"))
            .replace(/\{\{email\}\}/g, escapeHtml(user.email))
            .replace(/\{\{role\}\}/g, escapeHtml(user.role || "User"))
            .replace(/\{\{status\}\}/g, escapeHtml(user.status || "Unknown"));
          await sendEmail({
            to: user.email,
            subject: String(subject).trim(),
            html: personalized.replace(/\n/g, "<br>"),
            text: personalized.replace(/<[^>]*>/g, ""),
          });
          return { success: true, email: user.email };
        } catch (error) {
          console.error(`Failed to send email to ${user.email}:`, error);
          return { success: false, email: user.email, error: error instanceof Error ? error.message : "Unknown error" };
        }
      })
    );

    const successful = results.filter((r) => r.success).length;
    return ok({
      success: true,
      message: `Emails sent successfully to ${successful} recipients`,
      results: { total: results.length, successful, failed: results.length - successful, details: results },
    });
  }
);
