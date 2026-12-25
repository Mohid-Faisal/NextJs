import { createHandler, fail, ok } from "@/lib/api/handler";
import { escapeHtml } from "@/lib/core/format";
import { renderEmailLayout, sendEmail } from "@/lib/email";

const CONTACT_RECIPIENT = process.env.CONTACT_EMAIL || "psswwe@gmail.com";

export const POST = createHandler(
  {
    auth: "none",
    rateLimit: { requests: 5, windowMs: 60 * 60 * 1000, key: "contact" },
    errorMessage: "Failed to send your message. Please try again or email us directly.",
  },
  async ({ req }) => {
    const { company, name, phone, email, service, message } = await req.json();
    if (!name || !email || !message) return fail("Name, email and message are required.", 400);

    const html = renderEmailLayout({
      title: "New contact form submission",
      titleColor: "#1f2937",
      body: `<p>You have received a new message from the website contact form.</p>
        <div style="background-color:#f3f4f6;padding:20px;border-radius:8px;margin:20px 0;">
          <p style="margin:0 0 8px 0;"><strong>Name:</strong> ${escapeHtml(String(name))}</p>
          <p style="margin:0 0 8px 0;"><strong>Email:</strong> <a href="mailto:${escapeHtml(String(email))}">${escapeHtml(String(email))}</a></p>
          ${company ? `<p style="margin:0 0 8px 0;"><strong>Company:</strong> ${escapeHtml(String(company))}</p>` : ""}
          ${phone ? `<p style="margin:0 0 8px 0;"><strong>Phone:</strong> ${escapeHtml(String(phone))}</p>` : ""}
          ${service ? `<p style="margin:0 0 8px 0;"><strong>Service:</strong> ${escapeHtml(String(service))}</p>` : ""}
        </div>
        <h3 style="color:#374151;">Message</h3>
        <div style="background-color:#ffffff;border:1px solid #e5e7eb;padding:16px;border-radius:6px;white-space:pre-wrap;">${escapeHtml(String(message))}</div>`,
      footer: `<p style="color:#6b7280;font-size:12px;margin-top:24px;">Sent from PSS Worldwide contact form at ${new Date().toISOString()}</p>`,
    });

    const text = [
      `New contact from ${name} (${email})`,
      company ? `Company: ${company}` : "",
      phone ? `Phone: ${phone}` : "",
      service ? `Service: ${service}` : "",
      "",
      "Message:",
      message,
    ].filter(Boolean).join("\n");

    await sendEmail({
      to: CONTACT_RECIPIENT,
      subject: `Contact form: ${service ? `[${service}] ` : ""}from ${name}`,
      html,
      text,
    });
    return ok({ success: true, message: "Message sent successfully." });
  }
);
