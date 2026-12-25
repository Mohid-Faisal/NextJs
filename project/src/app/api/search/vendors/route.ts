import { prisma } from "@/lib/prisma";
import { createHandler, ok } from "@/lib/api/handler";
import { orgWhere } from "@/lib/core/tenant";
import { buildCountrySearchOr } from "@/lib/rates/parser";

export const GET = createHandler(async ({ session, searchParams }) => {
  const q = searchParams.get("query") || "";
  if (q.length < 2) return ok([]);

  const rows = await prisma.vendors
    .findMany({
      where: orgWhere(session, { OR: buildCountrySearchOr(q, ["CompanyName", "PersonName", "Email", "Phone", "Country"]) }),
      take: 10,
      select: { id: true, CompanyName: true, PersonName: true, Email: true, Phone: true, Address: true, Country: true },
    })
    .catch(() => []);

  return ok(rows.map(({ CompanyName, ...rest }) => ({ ...rest, Company: CompanyName })));
});
