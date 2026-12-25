import { prisma } from "@/lib/prisma";
import { escapeHtml } from "@/lib/core/format";
import { absoluteUrl } from "@/lib/seo";
import { sendMarketplaceNotification } from "./store";
import { matchProvidersForInquiry } from "./matching";
import type { PublicVendor } from "./types";

async function sendWhatsAppBusinessMessage(
  toPhone: string | null | undefined,
  text: string
): Promise<boolean> {
  const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();
  const accessToken = process.env.WHATSAPP_ACCESS_TOKEN?.trim();
  const cleanPhone = (toPhone || "").replace(/[^\d]/g, "");
  if (!phoneId || !accessToken || !cleanPhone) return false;

  try {
    const res = await fetch(
      `https://graph.facebook.com/v19.0/${encodeURIComponent(phoneId)}/messages`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          to: cleanPhone,
          type: "text",
          text: { body: text },
        }),
      }
    );
    return res.ok;
  } catch (err) {
    console.error("WhatsApp Business API error:", err);
    return false;
  }
}

/**
 * Multi-channel dispatcher (In-App + Email + WhatsApp Business API)
 * respecting each recipient's MarketplaceNotificationPreference.
 */
export async function dispatchMarketplaceNotification(opts: {
  recipientEmail: string;
  recipientPhone?: string | null;
  inquiryId?: number | null;
  vendorId?: number | null;
  quoteId?: number | null;
  category: "RFQ" | "QUOTE" | "MESSAGE" | "SHIPMENT";
  title: string;
  body: string;
  emailSubject: string;
  emailHtml: string;
  actionUrl?: string | null;
}) {
  const emailLower = opts.recipientEmail.trim().toLowerCase();
  const pref = await prisma.marketplaceNotificationPreference
    .findUnique({ where: { email: emailLower } })
    .catch(() => null);

  const allowed =
    opts.category === "RFQ"
      ? (pref?.rfqUpdates ?? true)
      : opts.category === "QUOTE"
        ? (pref?.quoteUpdates ?? true)
        : opts.category === "MESSAGE"
          ? (pref?.messageUpdates ?? true)
          : true;
  if (!allowed) return;

  const tasks: Promise<unknown>[] = [];
  if (pref?.inAppEnabled ?? true) {
    tasks.push(
      prisma.marketplaceNotification
        .create({
          data: {
            recipientEmail: emailLower,
            inquiryId: opts.inquiryId ?? null,
            vendorId: opts.vendorId ?? null,
            quoteId: opts.quoteId ?? null,
            channel: "IN_APP",
            category: opts.category,
            title: opts.title,
            body: opts.body,
            actionUrl: opts.actionUrl ?? "/marketplace",
          },
        })
        .catch(() => null)
    );
  }
  if (pref?.emailEnabled ?? true) {
    tasks.push(
      sendMarketplaceNotification({
        to: opts.recipientEmail,
        subject: opts.emailSubject,
        html: opts.emailHtml,
        text: opts.body,
      })
    );
  }
  const targetPhone = pref?.whatsappNumber || opts.recipientPhone;
  if ((pref?.whatsappEnabled ?? true) && targetPhone) {
    tasks.push(
      sendWhatsAppBusinessMessage(
        targetPhone,
        `${opts.title}\n${opts.body}${opts.actionUrl ? `\n${opts.actionUrl}` : ""}`
      )
    );
  }
  await Promise.all(tasks);
}

/**
 * Matches providers for an inquiry and dispatches multi-channel alerts to the top 5.
 */
export async function notifyMatchedProvidersForInquiry(
  inquiry: {
    id: number;
    referenceCode: string;
    originCountry: string;
    originCity: string;
    destinationCountry: string;
    destinationCity: string;
    serviceMode: string;
    cargoType: string;
    weightKg: number;
    customsRequired: boolean;
    insuranceRequired: boolean;
    budgetMax: number | null;
    preferredDeliveryTime: string | null;
  },
  vendors: PublicVendor[],
  invitedEmails: string[] = []
) {
  const matched = matchProvidersForInquiry(inquiry, vendors, invitedEmails).slice(0, 5);
  if (matched.length === 0) return [];

  const rfqUrl = absoluteUrl(`/marketplace?rfqId=${inquiry.id}`);
  await Promise.all(
    matched.map((m) => {
      const subject = `${m.isInvited ? "Invited RFQ" : "Matched RFQ"} (${m.score}% Match): ${inquiry.referenceCode}`;
      return dispatchMarketplaceNotification({
        recipientEmail: m.vendor.contactEmail,
        recipientPhone: m.vendor.contactPhone,
        inquiryId: inquiry.id,
        vendorId: m.vendor.id,
        category: "RFQ",
        title: subject,
        body: `${inquiry.originCity}, ${inquiry.originCountry} → ${inquiry.destinationCity}, ${inquiry.destinationCountry} · ${inquiry.cargoType} (${inquiry.weightKg} kg)`,
        emailSubject: subject,
        emailHtml: `<p>Hello <strong>${escapeHtml(m.vendor.companyName)}</strong>, inquiry <strong>${escapeHtml(inquiry.referenceCode)}</strong> (${escapeHtml(inquiry.originCity)}, ${escapeHtml(inquiry.originCountry)} → ${escapeHtml(inquiry.destinationCity)}, ${escapeHtml(inquiry.destinationCountry)}) is a <strong>${m.score}% match</strong> for your capabilities. <a href="${rfqUrl}">Submit Quotation</a>.</p>`,
        actionUrl: rfqUrl,
      });
    })
  );
  return matched;
}
