import { prisma } from "@/lib/prisma";
import { createHandler, ok } from "@/lib/api/handler";
import { orgWhere } from "@/lib/core/tenant";

export const GET = createHandler(async ({ session, searchParams }) => {
  const q = (searchParams.get("query") || "").trim();
  if (q.length < 2) return ok([]);

  const rows = await prisma.recipients
    .findMany({
      where: orgWhere(session, {
        OR: [{ CompanyName: { contains: q } }, { PersonName: { contains: q } }, { Email: { contains: q } }, { Phone: { contains: q } }],
      }),
      take: 10,
      select: { id: true, CompanyName: true, PersonName: true, Email: true, Phone: true, Address: true, Country: true, State: true, City: true, Zip: true },
    })
    .catch(() => []);

  return ok(rows.map(({ CompanyName, ...rest }) => ({ ...rest, Company: CompanyName })));
});
