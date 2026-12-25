import { saveLocalUpload } from "@/lib/storage/localUploads";

const ALLOWED_EXTS = [".jpg", ".jpeg", ".png", ".gif", ".webp", ".pdf"];
const ALLOWED_MIMES = new Set(["image/jpeg", "image/png", "image/gif", "image/webp", "application/pdf"]);

export async function relayCpanelStorage(storageUrl: string, form: FormData, verb: "upload" | "delete") {
  const res = await fetch(storageUrl, { method: "POST", body: form });
  const prep = verb === "upload" ? "to" : "from";
  if (!res.ok) return { error: `Failed to ${verb} file ${prep} storage: ${res.statusText}` };
  const data = await res.json();
  if (!data.success) return { error: data.error || `Failed to ${verb} file ${prep} storage` };
  return { data };
}

export async function validateAndStoreUpload(
  file: File | null,
  opts: { maxBytes: number; maxLabel: string; category: string; strictDeclaredMime?: boolean }
): Promise<{ url: string; error?: undefined; status?: undefined } | { url?: undefined; error: string; status: number }> {
  if (!file) return { error: "No file provided", status: 400 };
  if (file.size > opts.maxBytes) return { error: `File too large (${opts.maxLabel})`, status: 400 };

  const extIdx = (file.name || "").lastIndexOf(".");
  const ext = extIdx === -1 ? "" : file.name.slice(extIdx).toLowerCase();
  if (!ALLOWED_EXTS.includes(ext)) return { error: `File type not allowed. Accepted: ${ALLOWED_EXTS.join(", ")}`, status: 400 };

  const normalizedMime = file.type === "image/jpg" ? "image/jpeg" : file.type;
  if (opts.strictDeclaredMime && !ALLOWED_MIMES.has(normalizedMime)) {
    return { error: "Invalid file type. Accepted: JPEG, PNG, WebP, GIF, PDF", status: 400 };
  }
  if (!opts.strictDeclaredMime && file.type && !file.type.startsWith("image/") && file.type !== "application/pdf") {
    return { error: "Only image and PDF files are accepted", status: 400 };
  }

  try {
    const { fileTypeFromBuffer } = await import("file-type");
    const detected = await fileTypeFromBuffer(Buffer.from(await file.arrayBuffer()));
    if (!detected || !ALLOWED_MIMES.has(detected.mime)) {
      return { error: "File content does not look like an allowed type", status: 400 };
    }
    if (!opts.strictDeclaredMime && normalizedMime && normalizedMime !== "application/octet-stream" && normalizedMime !== detected.mime) {
      return { error: "File content does not match its declared type", status: 400 };
    }
  } catch {
    return { error: "Could not read file contents", status: 400 };
  }

  const storageUrl = process.env.NEXT_PUBLIC_CPANEL_STORAGE_URL;
  const secretKey = process.env.CPANEL_UPLOAD_SECRET_KEY;
  if (!storageUrl || !secretKey) {
    const saved = await saveLocalUpload(file, ext);
    return { url: saved.url };
  }

  const form = new FormData();
  form.append("file", file);
  form.append("category", opts.category);
  form.append("secret_key", secretKey);
  form.append("action", "upload");

  const relayed = await relayCpanelStorage(storageUrl, form, "upload");
  if (relayed.error) return { error: relayed.error, status: 500 };
  return { url: relayed.data.url };
}
