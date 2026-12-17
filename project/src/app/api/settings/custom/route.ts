import { prisma } from "@/lib/prisma";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireApiSession } from "@/lib/auth/requireApiSession";
import type { SessionPayload } from "@/lib/auth/session";
import { withAuth } from "@/lib/api/withAuth";
import { audit } from "@/lib/audit";

/**
 * SECURITY: AppSetting is a platform-global table. Previously ANY
 * authenticated user (any role, any tenant) could overwrite any key —
 * including `settings_role_permissions`, which governs permissions for
 * EVERY tenant.
 *
 * Now:
 *  - Writes are restricted to org OWNER/ADMIN (via withAuth).
 *  - Every write goes to an org-scoped key: `org{organizationId}:{key}`.
 *  - Reads resolve the org-scoped key first and fall back to the legacy
 *    global row for backwards compatibility.
 */

function scopedKey(session: SessionPayload, key: string): string {
  return `org${session.organizationId}:${key}`;
}

async function readSetting(session: SessionPayload, key: string) {
  const scoped = await prisma.appSetting.findUnique({
    where: { key: scopedKey(session, key) },
  });
  if (scoped) return scoped;

  // Legacy fallback: pre-hardening global rows.
  return prisma.appSetting.findUnique({ where: { key } });
}

export async function GET(req: NextRequest) {
  const auth = await requireApiSession(req);
  if (auth.error) return auth.error;
  const session = auth.session;

  const key = req.nextUrl.searchParams.get("key");
  if (!key) {
    return NextResponse.json({ error: "Missing key parameter" }, { status: 400 });
  }

  const setting = await readSetting(session, key);

  if (!setting) {
    // Provide default values if not configured yet
    if (key === "settings_notifications") {
      const defaultNotifications = [
        { event: "Shipment Created", email: true, whatsapp: false, webhook: false },
        { event: "Out for Delivery", email: true, whatsapp: false, webhook: false },
        { event: "Delivered", email: true, whatsapp: false, webhook: false },
        { event: "Exception", email: true, whatsapp: false, webhook: false }
      ];
      return NextResponse.json({ value: JSON.stringify(defaultNotifications) });
    }
    if (key === "settings_notification_templates") {
      const defaultTemplates = [
        {
          event: "Shipment Created",
          emailSubject: "Shipment {{trackingNumber}} has been created",
          emailBody: "Hello {{customerName}},\n\nYour shipment ({{trackingNumber}}) from {{origin}} to {{destination}} has been created and is being processed.",
          whatsappBody: "Hi {{customerName}}, your shipment {{trackingNumber}} has been created ({{origin}} -> {{destination}})."
        },
        {
          event: "Out for Delivery",
          emailSubject: "Shipment {{trackingNumber}} is out for delivery",
          emailBody: "Hello {{customerName}},\n\nGood news! Your shipment ({{trackingNumber}}) is out for delivery today.",
          whatsappBody: "Hi {{customerName}}, your shipment {{trackingNumber}} is out for delivery!"
        },
        {
          event: "Delivered",
          emailSubject: "Shipment {{trackingNumber}} delivered",
          emailBody: "Hello {{customerName}},\n\nYour shipment ({{trackingNumber}}) has been delivered. Thank you for shipping with us!",
          whatsappBody: "Hi {{customerName}}, your shipment {{trackingNumber}} has been delivered."
        },
        {
          event: "Exception",
          emailSubject: "Action needed: Update on shipment {{trackingNumber}}",
          emailBody: "Hello {{customerName}},\n\nThere is an exception update on your shipment ({{trackingNumber}}): {{status}}. Please contact support if you need assistance.",
          whatsappBody: "Alert for {{customerName}}: Shipment {{trackingNumber}} has an exception ({{status}})."
        }
      ];
      return NextResponse.json({ value: JSON.stringify(defaultTemplates) });
    }
    if (key === "settings_notification_channels") {
      const defaultChannels = {
        email: {
          enabled: true,
          senderName: "Logistics Notifications",
          senderEmail: "",
          replyTo: ""
        },
        whatsapp: {
          enabled: false,
          provider: "Meta Cloud API",
          phoneNumberId: "",
          apiToken: ""
        },
        webhook: {
          enabled: false,
          url: "",
          secret: ""
        }
      };
      return NextResponse.json({ value: JSON.stringify(defaultChannels) });
    }
    if (key === "settings_billing") {
      const defaultBilling = {
        currency: "USD - United States Dollar ($)",
        tax: "0%",
        paymentTerms: "Payment is due upon receipt.",
        invoiceFooter: "Thank you for your business.",
        invoiceDesign: "MODERN PURPLE"
      };
      return NextResponse.json({ value: JSON.stringify(defaultBilling) });
    }
    if (key === "settings_role_permissions") {
      const defaultPermissions = {
        "Customer": ["view_activity", "view_map", "view_dashboard", "view_shipments"],
        "Vendor": ["view_activity", "view_dashboard", "view_shipments", "update_status"],
        "Employee": ["view_activity", "view_analytics", "view_dashboard", "view_shipments", "create_shipment", "edit_shipment", "update_status", "view_customers", "view_vendors"],
        "Admin": ["view_activity", "view_analytics", "view_kpis", "view_map", "view_revenue", "view_dashboard", "view_shipments", "create_shipment", "edit_shipment", "delete_shipment", "bulk_delete", "export_shipments", "update_status", "view_customers", "manage_customers", "view_vendors", "manage_vendors", "view_config", "manage_statuses", "manage_services", "manage_hscodes", "manage_billing"],
        "Super Admin": ["view_activity", "view_analytics", "view_kpis", "view_map", "view_revenue", "view_dashboard", "view_shipments", "create_shipment", "edit_shipment", "delete_shipment", "bulk_delete", "export_shipments", "update_status", "view_customers", "manage_customers", "view_vendors", "manage_vendors", "view_config", "manage_statuses", "manage_services", "manage_hscodes", "manage_billing"]
      };
      return NextResponse.json({ value: JSON.stringify(defaultPermissions) });
    }
    if (key === "settings_booking_numbering") {
      const defaultBookingNumbering = {
        prefix: "BK",
        suffix: "",
        padding: 8,
        nextNumber: 1,
        reset: "Never"
      };
      return NextResponse.json({ value: JSON.stringify(defaultBookingNumbering) });
    }
    return NextResponse.json({ value: null });
  }

  return NextResponse.json(setting);
}

const writeSettingSchema = z.object({
  key: z.string().min(1).max(200),
  value: z.string().max(100_000),
});

// Writes are OWNER/ADMIN-only and rate limited; the body is validated
// server-side via withAuth + Zod.
export const POST = withAuth(
  {
    roles: ["OWNER", "ADMIN"],
    limit: { requests: 60, windowMs: 60 * 1000 },
    bodySchema: writeSettingSchema,
  },
  async ({ req, session, body }) => {
    const setting = await prisma.appSetting.upsert({
      where: { key: scopedKey(session, body.key) },
      update: { value: body.value },
      create: { key: scopedKey(session, body.key), value: body.value },
    });

    // Role/permission changes are security-relevant — record them.
    if (body.key === "settings_role_permissions") {
      await audit(session, req, "permissions.updated", "AppSetting", body.key);
    }

    return NextResponse.json(setting);
  }
);
