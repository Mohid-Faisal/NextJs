import { prisma } from "@/lib/prisma";
import { createHandler, ok } from "@/lib/api/handler";
import { orgWhere } from "@/lib/core/tenant";
import { parseListPaging } from "@/lib/core/format";
import { buildCountrySearchOr, resolveListSort } from "@/lib/rates/parser";

const SORT_FIELDS = ["id", "CompanyName", "PersonName", "Phone", "City", "Country", "createdAt"] as const;

export const GET = createHandler(async ({ session, searchParams }) => {
  const { take, skip } = parseListPaging(searchParams, 10);
  const status = searchParams.get("status") || undefined;
  const onlyRemote = searchParams.get("onlyRemote") === "true";
  const search = searchParams.get("search")?.trim() || "";

  const where = orgWhere(session, {
    ...(status ? { ActiveStatus: status } : {}),
    ...(onlyRemote ? { isRemoteArea: true } : {}),
    ...(search ? { OR: buildCountrySearchOr(search, ["CompanyName", "PersonName", "Phone", "City", "Country"]) } : {}),
  });

  const [recipients, total, remoteCount] = await Promise.all([
    prisma.recipients.findMany({ where, orderBy: resolveListSort(searchParams, SORT_FIELDS), skip, take }),
    prisma.recipients.count({ where }),
    onlyRemote ? Promise.resolve(-1) : prisma.recipients.count({ where: { ...where, isRemoteArea: true } }),
  ]);
  const remoteTotal = onlyRemote ? total : remoteCount;

  const companyNames = recipients.map((r) => r.CompanyName).filter((n): n is string => typeof n === "string" && n.length > 0);
  const counts = companyNames.length > 0
    ? await prisma.shipment.groupBy({
        by: ["recipientName"],
        where: orgWhere(session, { recipientName: { in: companyNames } }),
        _count: { _all: true },
      })
    : [];

  const countMap = new Map(
    counts.filter((r): r is typeof r & { recipientName: string } => typeof r.recipientName === "string").map((r) => [r.recipientName, r._count._all])
  );

  return ok({
    recipients: recipients.map((r) => ({ ...r, sentCount: (r.CompanyName && countMap.get(r.CompanyName)) || 0 })),
    total,
    remoteTotal,
  });
});
