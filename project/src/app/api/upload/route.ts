import { prisma } from "@/lib/prisma";
import { createHandler, fail, ok } from "@/lib/api/handler";
import { deleteLocalUpload, extractLocalUploadFilename } from "@/lib/storage/localUploads";
import { relayCpanelStorage, validateAndStoreUpload } from "@/lib/billing/uploadHelper";

export const dynamic = "force-dynamic";

export const POST = createHandler(
  { auth: "session", rateLimit: { requests: 30, windowMs: 60 * 60 * 1000, key: "upload" }, errorMessage: "Failed to upload file" },
  async ({ req }) => {
    const file = (await req.formData()).get("file") as File | null;
    const result = await validateAndStoreUpload(file, {
      maxBytes: 10 * 1024 * 1024, maxLabel: "max 10MB", category: "receipts",
    });
    if (result.error) return fail(result.error, result.status);
    return ok({ success: true, url: result.url });
  }
);

export const DELETE = createHandler(
  { auth: "session", errorMessage: "Failed to delete file" },
  async ({ req, orgId }) => {
    const body = await req.json();
    const url: string | undefined = body?.url;
    if (!url || typeof url !== "string") return fail("No URL provided", 400);

    const [customerRef, proofRef] = await Promise.all([
      prisma.customers.findFirst({ where: { organizationId: orgId, FilePath: url }, select: { id: true } }),
      prisma.paymentProof.findFirst({ where: { organizationId: orgId, receiptUrl: url }, select: { id: true } }),
    ]);
    if (!customerRef && !proofRef) return fail("File is not associated with your organization", 403);

    if (extractLocalUploadFilename(url)) {
      await deleteLocalUpload(url);
      return ok({ success: true });
    }

    const storageUrl = process.env.NEXT_PUBLIC_CPANEL_STORAGE_URL;
    const secretKey = process.env.CPANEL_UPLOAD_SECRET_KEY;
    if (!storageUrl || !secretKey) return fail("Storage configuration is missing on the server", 500);

    const form = new FormData();
    form.append("action", "delete");
    form.append("url", url);
    form.append("secret_key", secretKey);
    const relayed = await relayCpanelStorage(storageUrl, form, "delete");
    if (relayed.error) return fail(relayed.error, 500);
    return ok({ success: true });
  }
);
