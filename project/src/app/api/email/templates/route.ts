import { createHandler, fail, ok } from "@/lib/api/handler";

type EmailTemplate = { id: number; name: string; subject: string; body: string; category: string; createdAt: string };
type OrgTemplates = { templates: EmailTemplate[]; nextId: number };

const MAX_TEMPLATES_PER_ORG = 100;
const DEFAULT_TEMPLATES: Omit<EmailTemplate, "createdAt">[] = [
  { id: 1, name: "Welcome Email", subject: "Welcome to Our Service!", body: "Dear {{name}},\n\nWelcome to our platform! We're excited to have you on board.\n\nBest regards,\nThe Team", category: "Welcome" },
  { id: 2, name: "Shipment Update", subject: "Your Shipment Status Update", body: "Dear {{name}},\n\nYour shipment {{tracking_id}} has been updated.\n\nCurrent Status: {{status}}\n\nThank you for choosing our service.\n\nBest regards,\nThe Team", category: "Shipment" },
  { id: 3, name: "Payment Reminder", subject: "Payment Reminder", body: "Dear {{name}},\n\nThis is a friendly reminder that payment for invoice {{invoice_number}} is due.\n\nAmount: {{amount}}\nDue Date: {{due_date}}\n\nPlease process the payment at your earliest convenience.\n\nBest regards,\nThe Team", category: "Payment" },
];

const orgTemplateStore = new Map<number, OrgTemplates>();

function getOrgTemplates(organizationId: number): OrgTemplates {
  let entry = orgTemplateStore.get(organizationId);
  if (!entry) {
    const now = new Date().toISOString();
    entry = { templates: DEFAULT_TEMPLATES.map((t, i) => ({ ...t, id: i + 1, createdAt: now })), nextId: DEFAULT_TEMPLATES.length + 1 };
    orgTemplateStore.set(organizationId, entry);
  }
  return entry;
}

function parseTemplateFields(body: Record<string, unknown>) {
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const subject = typeof body.subject === "string" ? body.subject.trim() : "";
  const content = typeof body.body === "string" ? body.body.trim() : "";
  const category = typeof body.category === "string" ? body.category.trim() : "";
  if (!name) return { error: "Template name is required" };
  if (!subject) return { error: "Subject is required" };
  if (!content) return { error: "Template body is required" };
  if (!category) return { error: "Category is required" };
  return {
    fields: {
      name: name.slice(0, 200),
      subject: subject.slice(0, 300),
      body: content.slice(0, 20000),
      category: category.slice(0, 100),
    },
  };
}

export const GET = createHandler({ roles: ["OWNER", "ADMIN"] }, async ({ orgId, searchParams }) => {
  const category = searchParams.get("category") || "";
  const search = (searchParams.get("search") || "").toLowerCase();
  const data = getOrgTemplates(orgId).templates.filter(
    (t) =>
      (!category || t.category === category) &&
      (!search || t.name.toLowerCase().includes(search) || t.subject.toLowerCase().includes(search) || t.body.toLowerCase().includes(search))
  );
  return ok({ success: true, data });
});

export const POST = createHandler({ roles: ["OWNER", "ADMIN"] }, async ({ req, orgId }) => {
  const store = getOrgTemplates(orgId);
  if (store.templates.length >= MAX_TEMPLATES_PER_ORG) {
    return fail(`Template limit reached (${MAX_TEMPLATES_PER_ORG})`, 400);
  }
  const parsed = parseTemplateFields(await req.json());
  if ("error" in parsed) return fail(parsed.error!, 400);
  const template: EmailTemplate = { id: store.nextId++, ...parsed.fields, createdAt: new Date().toISOString() };
  store.templates.push(template);
  return ok({ success: true, message: "Template created successfully", data: template });
});

export const PUT = createHandler({ roles: ["OWNER", "ADMIN"] }, async ({ req, orgId }) => {
  const store = getOrgTemplates(orgId);
  const body = await req.json();
  if (!body.id) return fail("Template ID is required", 400);
  const parsed = parseTemplateFields(body);
  if ("error" in parsed) return fail(parsed.error!, 400);

  const idx = store.templates.findIndex((t) => t.id === parseInt(String(body.id), 10));
  if (idx === -1) return fail("Template not found", 404);
  store.templates[idx] = { ...store.templates[idx], ...parsed.fields };
  return ok({ success: true, message: "Template updated successfully", data: store.templates[idx] });
});

export const DELETE = createHandler({ roles: ["OWNER", "ADMIN"] }, async ({ orgId, searchParams }) => {
  const id = searchParams.get("id");
  if (!id) return fail("Template ID is required", 400);
  const store = getOrgTemplates(orgId);
  const idx = store.templates.findIndex((t) => t.id === parseInt(id, 10));
  if (idx === -1) return fail("Template not found", 404);
  const [deleted] = store.templates.splice(idx, 1);
  return ok({ success: true, message: "Template deleted successfully", data: deleted });
});
