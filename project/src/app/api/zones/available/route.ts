import { prisma } from "@/lib/prisma";
import { createHandler, ok } from "@/lib/api/handler";
import { orgWhere } from "@/lib/core/tenant";

export const GET = createHandler({ errorMessage: "Failed to fetch available zones" }, async ({ session }) => {
  const data = await prisma.filename.findMany({
    where: orgWhere(session, { fileType: "zone" }),
    select: { id: true, filename: true, service: true, uploadedAt: true },
    orderBy: { service: "asc" },
  });
  return ok({ success: true, data });
});
