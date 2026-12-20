import { NextRequest, NextResponse } from "next/server";
import { rateLimit, rateLimitResponse, getClientIp } from "@/lib/rateLimit";
import { saveLocalUpload } from "@/lib/storage/localUploads";

// Public upload endpoint for signup receipt screenshots (no auth required —
// used before account creation). Hardened with strict type/extension checks,
// size caps and per-IP rate limiting to prevent abuse as a free file host.
const ALLOWED_EXTENSIONS = [".jpg", ".jpeg", ".png", ".webp", ".gif", ".pdf"];

export async function POST(request: NextRequest) {
  try {
    const ip = getClientIp(request);
    const limit = rateLimit(`signup-upload:${ip}`, 10, 60 * 60 * 1000);
    if (!limit.allowed) return rateLimitResponse(limit);

    const formData = await request.formData();
    const file = formData.get("file") as File | null;

    if (!file) {
      return NextResponse.json({ error: "No file provided" }, { status: 400 });
    }

    // Validate file type (declared MIME + extension must both be allowed)
    const allowedTypes = ["image/jpeg", "image/png", "image/webp", "image/gif", "application/pdf"];
    const normalizedType = file.type === "image/jpg" ? "image/jpeg" : file.type;
    if (!allowedTypes.includes(normalizedType)) {
      return NextResponse.json({ error: "Invalid file type. Accepted: JPEG, PNG, WebP, GIF, PDF" }, { status: 400 });
    }

    const name = file.name || "";
    const extIdx = name.lastIndexOf(".");
    const ext = extIdx === -1 ? "" : name.slice(extIdx).toLowerCase();
    if (!ALLOWED_EXTENSIONS.includes(ext)) {
      return NextResponse.json({ error: "Invalid file extension" }, { status: 400 });
    }

    // Max 5MB
    if (file.size > 5 * 1024 * 1024) {
      return NextResponse.json({ error: "File too large. Maximum 5MB." }, { status: 400 });
    }

    // SECURITY: sniff actual content — declared MIME/extension are spoofable.
    try {
      const { fileTypeFromBuffer } = await import("file-type");
      const buffer = Buffer.from(await file.arrayBuffer());
      const detected = await fileTypeFromBuffer(buffer);
      if (!detected || !allowedTypes.includes(detected.mime)) {
        return NextResponse.json(
          { error: "File content does not look like an allowed type" },
          { status: 400 }
        );
      }
    } catch {
      return NextResponse.json({ error: "Could not read file contents" }, { status: 400 });
    }

    const storageUrl = process.env.NEXT_PUBLIC_CPANEL_STORAGE_URL;
    const secretKey = process.env.CPANEL_UPLOAD_SECRET_KEY;

    if (!storageUrl || !secretKey) {
      const saved = await saveLocalUpload(file, ext);
      return NextResponse.json({
        success: true,
        url: saved.url,
      });
    }

    const cpanelFormData = new FormData();
    cpanelFormData.append("file", file);
    cpanelFormData.append("category", "signup-receipts");
    cpanelFormData.append("secret_key", secretKey);
    cpanelFormData.append("action", "upload");

    const response = await fetch(storageUrl, {
      method: "POST",
      body: cpanelFormData,
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error("❌ cPanel storage upload error response:", errorText);
      return NextResponse.json(
        { error: `Failed to upload file to storage: ${response.statusText}` },
        { status: 500 }
      );
    }

    const data = await response.json();
    if (!data.success) {
      return NextResponse.json(
        { error: data.error || "Failed to upload file to storage" },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      url: data.url,
    });
  } catch (error) {
    console.error("Signup upload error:", error);
    return NextResponse.json({ error: "Upload failed" }, { status: 500 });
  }
}
