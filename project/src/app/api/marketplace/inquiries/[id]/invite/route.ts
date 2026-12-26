import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { audit } from "@/lib/audit";
import { isSuperAdmin } from "@/lib/core/auth";
import { fail, ok, withMarketplaceAuth } from "@/lib/api/handler";
import {
  escapeHtml,
  invalidateMarketplaceCache,
  isInquiryOwner,
  parseMarketplaceBody,
  renderMarketplaceEmail,
  sendMarketplaceNotification,
  snapshotForContext,
} from "@/lib/marketplace/store";
import { absoluteUrl } from "@/lib/seo";

const inviteSchema = z.object({
  vendorIds: z.array(z.coerce.number().int().positive()).min(1).max(20),
});

export const POST = withMarketplaceAuth(
  { loadVendor: false, parseIdParam: "id", errorMessage: "Unable to send provider invitations." },
  async (ctx) => {
    const parsed = await parseMarketplaceBody(ctx.req, inviteSchema, "Select at least one provider.");
    if (parsed.error) return parsed.error;

    const inquiry = await prisma.marketplaceInquiry.findUnique({ where: { id: ctx.id } });
    if (!inquiry) return fail("Inquiry not found.", 404);
    if (!isInquiryOwner(inquiry, ctx) && !(ctx.session && isSuperAdmin(ctx.session))) {
      return fail("Only the inquiry owner can invite specific providers.", 403);
    }

    const vendorsToInvite = await prisma.marketplaceVendor.findMany({
      where: { id: { in: parsed.data.vendorIds }, isActive: true, emailVerified: true },
    });
    if (vendorsToInvite.length === 0) return fail("No matching active providers found.", 404);

    const existingInvited = Array.isArray(inquiry.invitedVendorEmails)
      ? inquiry.invitedVendorEmails.map((e) => String(e).toLowerCase())
      : [];
    const mergedInvited = Array.from(
      new Set([...existingInvited, ...vendorsToInvite.map((v) => v.contactEmail.trim().toLowerCase())])
    );

    await prisma.marketplaceInquiry.update({ where: { id: inquiry.id }, data: { invitedVendorEmails: mergedInvited } });
    invalidateMarketplaceCache();

    const marketplaceUrl = absoluteUrl(`/marketplace?rfqId=${inquiry.id}`);
    await Promise.all([
      ...vendorsToInvite.map((vendor) =>
        sendMarketplaceNotification({
          to: vendor.contactEmail,
          subject: `Invitation to Quote: ${inquiry.referenceCode} (${inquiry.originCity} → ${inquiry.destinationCity})`,
          html: renderMarketplaceEmail({
            heading: "You Have Been Invited to Quote",
            introHtml: `<p>Hello <strong>${escapeHtml(vendor.companyName)}</strong>, a shipper invited you to submit a competitive quote for <strong>${escapeHtml(inquiry.referenceCode)}</strong>.</p>`,
            boxHtml: `<p style="margin:0 0 6px;"><strong>Corridor:</strong> ${escapeHtml(inquiry.originCity)}, ${escapeHtml(inquiry.originCountry)} → ${escapeHtml(inquiry.destinationCity)}, ${escapeHtml(inquiry.destinationCountry)}</p><p style="margin:0 0 6px;"><strong>Cargo:</strong> ${escapeHtml(inquiry.cargoType)} · ${inquiry.weightKg} kg · ${inquiry.pieces} pcs</p><p style="margin:0;"><strong>Incoterm:</strong> ${escapeHtml(inquiry.incoterm)}</p>`,
            ctas: [{ label: "Submit Your Quotation", url: marketplaceUrl }],
          }),
          text: `Invitation to quote on ${inquiry.referenceCode} (${inquiry.originCity} -> ${inquiry.destinationCity}). Submit quote at ${marketplaceUrl}`,
        })
      ),
      audit(
        ctx.session?.userId
          ? { userId: ctx.session.userId, email: ctx.session.email, organizationId: ctx.session.organizationId ?? null }
          : null,
        ctx.req,
        "marketplace.inquiry.invited",
        "MarketplaceInquiry",
        inquiry.id,
        { referenceCode: inquiry.referenceCode, invitedVendorIds: vendorsToInvite.map((v) => v.id) }
      ),
    ]);

    return ok({ success: true, invitedCount: vendorsToInvite.length, snapshot: await snapshotForContext(ctx) });
  }
);
