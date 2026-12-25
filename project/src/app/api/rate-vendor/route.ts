import { prisma } from "@/lib/prisma";
import { createHandler, ok } from "@/lib/api/handler";
import { orgWhere } from "@/lib/core/tenant";

export const GET = createHandler({ errorMessage: "Failed to fetch vendors" }, async ({ session }) => {
  const vendors = await prisma.vendors.findMany({
    where: orgWhere(session),
    select: { id: true, CompanyName: true },
    orderBy: { CompanyName: "asc" },
  });
  return ok(vendors);
});
