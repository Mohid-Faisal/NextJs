import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { createHandler, fail, ok } from "@/lib/api/handler";
import { audit } from "@/lib/audit";

const ADMIN_PERMS = [
  "view_activity", "view_analytics", "view_kpis", "view_map", "view_revenue", "view_dashboard", "view_shipments",
  "create_shipment", "edit_shipment", "delete_shipment", "bulk_delete", "export_shipments", "update_status",
  "view_customers", "manage_customers", "view_vendors", "manage_vendors", "view_config", "manage_statuses",
  "manage_services", "manage_hscodes", "manage_billing",
];

const DEFAULT_SETTINGS: Record<string, unknown> = {
  settings_notifications: ["Shipment Created", "Out for Delivery", "Delivered", "Exception"].map((event) => ({
    event, email: true, whatsapp: false, webhook: false,
  })),
  settings_notification_templates: [
    {
      event: "Shipment Created",
      emailSubject: "Shipment {{trackingNumber}} has been created",
      emailBody: "Hello {{customerName}},\n\nYour shipment ({{trackingNumber}}) from {{origin}} to {{destination}} has been created and is being processed.",
      whatsappBody: "Hi {{customerName}}, your shipment {{trackingNumber}} has been created ({{origin}} -> {{destination}}).",
    },
    {
      event: "Out for Delivery",
      emailSubject: "Shipment {{trackingNumber}} is out for delivery",
      emailBody: "Hello {{customerName}},\n\nGood news! Your shipment ({{trackingNumber}}) is out for delivery today.",
      whatsappBody: "Hi {{customerName}}, your shipment {{trackingNumber}} is out for delivery!",
    },
    {
      event: "Delivered",
      emailSubject: "Shipment {{trackingNumber}} delivered",
      emailBody: "Hello {{customerName}},\n\nYour shipment ({{trackingNumber}}) has been delivered. Thank you for shipping with us!",
      whatsappBody: "Hi {{customerName}}, your shipment {{trackingNumber}} has been delivered.",
    },
    {
      event: "Exception",
      emailSubject: "Action needed: Update on shipment {{trackingNumber}}",
      emailBody: "Hello {{customerName}},\n\nThere is an exception update on your shipment ({{trackingNumber}}): {{status}}. Please contact support if you need assistance.",
      whatsappBody: "Alert for {{customerName}}: Shipment {{trackingNumber}} has an exception ({{status}}).",
    },
  ],
  settings_notification_channels: {
    email: { enabled: true, senderName: "Logistics Notifications", senderEmail: "", replyTo: "" },
    whatsapp: { enabled: false, provider: "Meta Cloud API", phoneNumberId: "", apiToken: "" },
    webhook: { enabled: false, url: "", secret: "" },
  },
  settings_billing: {
    currency: "USD - United States Dollar ($)", tax: "0%", paymentTerms: "Payment is due upon receipt.",
    invoiceFooter: "Thank you for your business.", invoiceDesign: "MODERN PURPLE",
  },
  settings_role_permissions: {
    Customer: ["view_activity", "view_map", "view_dashboard", "view_shipments"],
    Vendor: ["view_activity", "view_dashboard", "view_shipments", "update_status"],
    Employee: ["view_activity", "view_analytics", "view_dashboard", "view_shipments", "create_shipment", "edit_shipment", "update_status", "view_customers", "view_vendors"],
    Admin: ADMIN_PERMS,
    "Super Admin": ADMIN_PERMS,
  },
  settings_booking_numbering: { prefix: "BK", suffix: "", padding: 8, nextNumber: 1, reset: "Never" },
};

const writeSettingSchema = z.object({ key: z.string().min(1).max(200), value: z.string().max(100_000) });

export const GET = createHandler(async ({ orgId, searchParams }) => {
  const key = searchParams.get("key");
  if (!key) return fail("Missing key parameter", 400);
  const setting =
    (await prisma.appSetting.findUnique({ where: { key: `org${orgId}:${key}` } })) ??
    (await prisma.appSetting.findUnique({ where: { key } }));
  return ok(setting ?? { value: key in DEFAULT_SETTINGS ? JSON.stringify(DEFAULT_SETTINGS[key]) : null });
});

export const POST = createHandler(
  { roles: ["OWNER", "ADMIN"], rateLimit: { requests: 60, windowMs: 60_000 }, bodySchema: writeSettingSchema },
  async ({ req, session, orgId, body }) => {
    const scoped = `org${orgId}:${body.key}`;
    const setting = await prisma.appSetting.upsert({
      where: { key: scoped }, update: { value: body.value }, create: { key: scoped, value: body.value },
    });
    if (body.key === "settings_role_permissions") await audit(session, req, "permissions.updated", "AppSetting", body.key);
    return ok(setting);
  }
);
