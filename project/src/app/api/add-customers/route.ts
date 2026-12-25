import { prisma } from "@/lib/prisma";
import { createHandler, ok } from "@/lib/api/handler";
import { orgData, orgWhere } from "@/lib/core/tenant";
import { validateRequiredPartyFields } from "@/lib/rates/parser";

const ALLOWED_EXTENSIONS = [".jpg", ".jpeg", ".png", ".gif", ".webp", ".pdf"];
const MAX_FILE_SIZE = 10 * 1024 * 1024;

async function getNextCustomerId(): Promise<number> {
  try {
    const last = await prisma.customers.findFirst({ orderBy: { id: "desc" }, select: { id: true } });
    return !last || last.id < 1000 ? 1000 : last.id + 5;
  } catch {
    return 1000;
  }
}

export const POST = createHandler({ permission: "manage_customers" }, async ({ req, session }) => {
  const formData = await req.formData();
  const file = formData.get("file") as File | null;
  const jsonStr = formData.get("form") as string | null;
  if (!jsonStr) return ok({ success: false, message: "Form data is required." }, 400);

  const obj = JSON.parse(jsonStr) as Record<string, string | undefined>;
  let fileUrl = "";

  if (file && file.size > 0) {
    if (file.size > MAX_FILE_SIZE) return ok({ success: false, message: "File too large (max 10MB)" }, 400);
    const dot = (file.name || "").lastIndexOf(".");
    const ext = dot === -1 ? "" : file.name.slice(dot).toLowerCase();
    if (ext && !ALLOWED_EXTENSIONS.includes(ext)) {
      return ok({ success: false, message: `File type not allowed. Accepted: ${ALLOWED_EXTENSIONS.join(", ")}` }, 400);
    }

    const storageUrl = process.env.NEXT_PUBLIC_CPANEL_STORAGE_URL;
    const secretKey = process.env.CPANEL_UPLOAD_SECRET_KEY;
    if (!storageUrl || !secretKey) {
      return ok({ success: false, message: "Storage configuration is missing on the server" }, 500);
    }

    const upload = new FormData();
    upload.append("file", file);
    upload.append("category", "customer-documents");
    upload.append("secret_key", secretKey);
    upload.append("action", "upload");

    const res = await fetch(storageUrl, { method: "POST", body: upload });
    if (!res.ok) return ok({ success: false, message: `Failed to upload customer document: ${res.statusText}` }, 500);
    const uploadJson = (await res.json()) as { success?: boolean; url?: string; error?: string };
    if (!uploadJson.success) {
      return ok({ success: false, message: uploadJson.error || "Failed to upload customer document to storage" }, 500);
    }
    fileUrl = uploadJson.url || "";
  }

  const missingErr = validateRequiredPartyFields(obj);
  if (missingErr) return ok({ success: false, message: missingErr }, 400);

  const existing = await prisma.customers.findFirst({ where: orgWhere(session, { CompanyName: obj.companyname! }) });
  if (existing) return ok({ success: false, message: "Customer already exists." }, 400);

  const baseData = {
    CompanyName: obj.companyname!,
    PersonName: obj.personname!,
    Email: obj.email || "",
    Phone: obj.phone || "",
    DocumentType: obj.documentType || "",
    DocumentNumber: obj.documentNumber || "",
    DocumentExpiry: obj.documentExpiry || "",
    Country: obj.country!,
    State: obj.state || "",
    City: obj.city || "",
    Zip: obj.zip || "",
    Address: obj.address || "",
    ActiveStatus: obj.activestatus || "Active",
    FilePath: fileUrl,
  };

  let customer;
  try {
    customer = await prisma.customers.create({ data: orgData(session, { id: await getNextCustomerId(), ...baseData }) });
  } catch (err: unknown) {
    if (typeof err === "object" && err !== null && (err as { code?: string }).code === "P2002") {
      customer = await prisma.customers.create({ data: orgData(session, baseData) });
    } else {
      throw err;
    }
  }

  return ok({ success: true, message: "Customer created and file uploaded successfully.", customer });
});
