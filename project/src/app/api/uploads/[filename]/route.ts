import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { createHandler, fail } from "@/lib/api/handler";
import { isSuperAdmin } from "@/lib/core/auth";
import { LOCAL_UPLOAD_FILENAME_REGEX, readLocalUpload } from "@/lib/storage/localUploads";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = createHandler<undefined, undefined, { filename: string }>(
  { auth: "session" },
  async ({ session, orgId, params }) => {
    const { filename } = params;
    if (!filename || !LOCAL_UPLOAD_FILENAME_REGEX.test(filename)) return fail("Invalid filename", 400);

    if (!isSuperAdmin(session)) {
      const url = `/api/uploads/${filename}`;
      const [proofRef, customerRef] = await Promise.all([
        prisma.paymentProof.findFirst({ where: { organizationId: orgId, receiptUrl: url }, select: { id: true } }),
        prisma.customers.findFirst({ where: { organizationId: orgId, FilePath: url }, select: { id: true } }),
      ]);
      if (!proofRef && !customerRef) return fail("Forbidden", 403);
    }

    const file = await readLocalUpload(filename);
    if (!file) return fail("File not found", 404);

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
);
