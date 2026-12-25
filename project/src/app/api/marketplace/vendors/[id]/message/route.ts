import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { fail, ok, withMarketplaceAuth } from "@/lib/api/handler";
import {
  escapeHtml,
  parseMarketplaceBody,
  renderMarketplaceEmail,
  sendMarketplaceNotification,
} from "@/lib/marketplace/store";

const directMessageSchema = z.object({
  senderName: z.string().trim().min(2, "Your name is required.").max(80),
  senderEmail: z.string().trim().email("Valid email address is required.").max(120),
  senderCompany: z.string().trim().max(100).optional().default(""),
  subject: z.string().trim().min(3, "Subject is required.").max(120),
  message: z.string().trim().min(10, "Please enter at least 10 characters.").max(1200),
});

export const POST = withMarketplaceAuth(
  {
    loadVendor: false,
    parseIdParam: "id",
    rateLimit: { key: "mkt-vendor-msg", requests: 15, windowMs: 3_600_000 },
    errorMessage: "Unable to send direct message right now.",
  },
  async ({ req, id }) => {
    const parsed = await parseMarketplaceBody(req, directMessageSchema, "Invalid direct message.");
    if (parsed.error) return parsed.error;

    const vendor = await prisma.marketplaceVendor.findUnique({
      where: { id },
      select: { id: true, companyName: true, contactEmail: true, isActive: true },
    });
    if (!vendor || !vendor.isActive) return fail("Provider not found.", 404);

    const input = parsed.data;
    const senderLabel = input.senderCompany ? `${input.senderName} (${input.senderCompany})` : input.senderName;

    await sendMarketplaceNotification({
      to: vendor.contactEmail,
      subject: `[PSS Marketplace Direct Message] ${input.subject}`,
      html: renderMarketplaceEmail({
        heading: `New Direct Message for ${escapeHtml(vendor.companyName)}`,
        introHtml: `<p style="color:#475569;font-size:14px;">You received a direct inquiry from <strong>${escapeHtml(senderLabel)}</strong> (<a href="mailto:${escapeHtml(input.senderEmail)}">${escapeHtml(input.senderEmail)}</a>) via the PSS Global Marketplace.</p>`,
        boxStyle: "background:#F0F6FF;border:1px solid #BFDBFE;border-radius:10px;padding:16px;margin:16px 0;",
        boxHtml: `<div style="font-size:12px;font-weight:700;color:#0057FF;margin-bottom:6px;">Subject: ${escapeHtml(input.subject)}</div><p style="margin:0;color:#0B1F3A;white-space:pre-line;line-height:1.6;">${escapeHtml(input.message)}</p>`,
        footerHtml: `<p style="font-size:12px;color:#64748B;">Reply directly to <strong>${escapeHtml(input.senderEmail)}</strong> to follow up.</p>`,
      }),
      text: `Direct Message for ${vendor.companyName}\nFrom: ${senderLabel} <${input.senderEmail}>\nSubject: ${input.subject}\n\n${input.message}`,
    });

    return ok({ success: true, vendorId: vendor.id, vendorName: vendor.companyName });
  }
);
