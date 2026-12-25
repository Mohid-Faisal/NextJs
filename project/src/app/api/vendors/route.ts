import { prisma } from "@/lib/prisma";
import { createHandler, ok } from "@/lib/api/handler";
import { orgWhere } from "@/lib/core/tenant";
import { parseListPaging } from "@/lib/core/format";
import { buildCountrySearchOr, resolveListSort } from "@/lib/rates/parser";

const SORT_FIELDS = ["id", "CompanyName", "PersonName", "Phone", "City", "Country", "createdAt"] as const;

export const GET = createHandler({ permission: "view_vendors" }, async ({ session, searchParams }) => {
  const { take, skip } = parseListPaging(searchParams, 10);
  const status = searchParams.get("status") || undefined;
  const search = searchParams.get("search")?.trim() || "";

  const where = orgWhere(session, {
    ...(status ? { ActiveStatus: status } : {}),
    ...(search ? { OR: buildCountrySearchOr(search, ["CompanyName", "PersonName", "Phone", "City", "Country"]) } : {}),
  });

  const [vendors, total] = await Promise.all([
    prisma.vendors.findMany({ where, orderBy: resolveListSort(searchParams, SORT_FIELDS), skip, take }),
    prisma.vendors.count({ where }),
  ]);

  return ok({ vendors, total });
});
