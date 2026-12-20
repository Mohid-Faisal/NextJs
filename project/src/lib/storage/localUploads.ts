import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

export const LOCAL_UPLOAD_FILENAME_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|jpeg|png|gif|webp|pdf)$/i;

export const MIME_BY_EXT: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".pdf": "application/pdf",
};

export function getLocalUploadDir(): string {
  const custom = process.env.LOCAL_UPLOAD_DIR?.trim();
  if (custom) return path.resolve(custom);
  return path.join(process.cwd(), "uploads", "receipts");
}

export async function saveLocalUpload(
  file: File,
  ext: string
): Promise<{ url: string; filename: string }> {
  const safeExt = ext.toLowerCase();
  if (!MIME_BY_EXT[safeExt]) {
    throw new Error("Unsupported file extension");
  }

  const dir = getLocalUploadDir();
  await fs.mkdir(dir, { recursive: true });

  const filename = `${crypto.randomUUID()}${safeExt}`;
  const filePath = path.join(dir, filename);
  const buffer = Buffer.from(await file.arrayBuffer());
  await fs.writeFile(filePath, buffer);

  return {
    filename,
    url: `/api/uploads/${filename}`,
  };
}

export function extractLocalUploadFilename(url: string): string | null {
  const prefix = "/api/uploads/";
  if (!url.startsWith(prefix)) return null;
  const filename = url.slice(prefix.length).trim();
  if (!LOCAL_UPLOAD_FILENAME_REGEX.test(filename)) return null;
  return filename;
}

export async function readLocalUpload(
  filename: string
): Promise<{ buffer: Buffer; contentType: string } | null> {
  if (!LOCAL_UPLOAD_FILENAME_REGEX.test(filename)) return null;
  const ext = path.extname(filename).toLowerCase();
  const contentType = MIME_BY_EXT[ext];
  if (!contentType) return null;

  const filePath = path.join(getLocalUploadDir(), filename);
  try {
    const buffer = await fs.readFile(filePath);
    return { buffer, contentType };
  } catch {
    return null;
  }
}

export async function deleteLocalUpload(url: string): Promise<boolean> {
  const filename = extractLocalUploadFilename(url);
  if (!filename) return false;

  const filePath = path.join(getLocalUploadDir(), filename);
  try {
    await fs.unlink(filePath);
    return true;
  } catch {
    return false;
  }
}
