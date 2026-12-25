import { prisma } from "@/lib/prisma";
import { createHandler, ok } from "@/lib/api/handler";
import { orgWhere } from "@/lib/core/tenant";

export const GET = createHandler(async ({ session }) => {
  const data = await prisma.serviceMode.findMany({
    where: orgWhere(session),
    orderBy: { name: "asc" },
  });
  return ok({ success: true, data });
});
