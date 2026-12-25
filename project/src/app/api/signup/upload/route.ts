import { createHandler, fail, ok } from "@/lib/api/handler";
import { validateAndStoreUpload } from "@/lib/billing/uploadHelper";

export const POST = createHandler(
  { auth: "none", rateLimit: { requests: 10, windowMs: 60 * 60 * 1000, key: "signup-upload" }, errorMessage: "Upload failed" },
  async ({ req }) => {
    const file = (await req.formData()).get("file") as File | null;
    const result = await validateAndStoreUpload(file, {
      maxBytes: 5 * 1024 * 1024, maxLabel: "Maximum 5MB.", category: "signup-receipts", strictDeclaredMime: true,
    });
    if (result.error) return fail(result.error, result.status);
    return ok({ success: true, url: result.url });
  }
);
