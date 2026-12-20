import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireApiSession } from "@/lib/auth/requireApiSession";
import {
  LOCAL_UPLOAD_FILENAME_REGEX,
  readLocalUpload,
} from "@/lib/storage/localUploads";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/uploads/[filename]
 * Serves locally-stored receipt/document uploads securely.
 * Allowed for SUPER_ADMIN (to review payment proofs) or members of the
 * organization that owns a record referencing this URL.
 */
export async function GET(
  req: NextRequest,
  context: { params: Promise<{ filename: string }> }
) {
  const auth = await requireApiSession(req);
  if (auth.error) return auth.error;
  const session = auth.session;

  const { filename } = await context.params;
  if (!filename || !LOCAL_UPLOAD_FILENAME_REGEX.test(filename)) {
    return NextResponse.json({ error: "Invalid filename" }, { status: 400 });
  }

  const url = `/api/uploads/${filename}`;
  const isSuperAdmin = session.platformRole === "SUPER_ADMIN";

  if (!isSuperAdmin) {
    const [proofRef, customerRef] = await Promise.all([
      prisma.paymentProof.findFirst({
        where: { organizationId: session.organizationId, receiptUrl: url },
        select: { id: true },
      }),
      prisma.customers.findFirst({
        where: { organizationId: session.organizationId, FilePath: url },
        select: { id: true },
      }),
    ]);

    if (!proofRef && !customerRef) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
  }

  const file = await readLocalUpload(filename);
  if (!file) {
    return NextResponse.json({ error: "File not found" }, { status: 404 });
  }

  return new NextResponse(new Uint8Array(file.buffer), {
    status: 200,
    headers: {
      "Content-Type": file.contentType,
      "Content-Disposition": `inline; filename="${filename}"`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, max-age=3600",
    },
  });
}
