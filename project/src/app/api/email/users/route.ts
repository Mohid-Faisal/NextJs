import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { createHandler, ok } from "@/lib/api/handler";

export const GET = createHandler({ roles: ["OWNER", "ADMIN"] }, async ({ orgId, searchParams }) => {
  const search = searchParams.get("search") || "";
  const role = searchParams.get("role") || "";
  const status = searchParams.get("status") || "";
  const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(searchParams.get("limit") || "50", 10) || 50));

  const where: Prisma.UserWhereInput = {
    memberships: { some: { organizationId: orgId } },
    ...(search ? { OR: [{ name: { contains: search } }, { email: { contains: search } }] } : {}),
    ...(role ? { role } : {}),
    ...(status ? { status } : {}),
  };

  const [users, total, orgUserIds] = await Promise.all([
    prisma.user.findMany({
      where,
      select: { id: true, name: true, email: true, role: true, status: true, createdAt: true },
      orderBy: { name: "asc" },
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.user.count({ where }),
    prisma.organizationMember.findMany({ where: { organizationId: orgId }, select: { userId: true } }),
  ]);

  const memberWhere = { id: { in: orgUserIds.map((m) => m.userId) } };
  const [roles, statuses] = await Promise.all([
    prisma.user.findMany({ where: memberWhere, select: { role: true }, distinct: ["role"], orderBy: { role: "asc" } }),
    prisma.user.findMany({ where: memberWhere, select: { status: true }, distinct: ["status"], orderBy: { status: "asc" } }),
  ]);

  return ok({
    success: true,
    data: {
      users,
      pagination: { page, limit, total, pages: Math.ceil(total / limit) },
      filters: { roles: roles.map((r) => r.role), statuses: statuses.map((s) => s.status) },
    },
  });
});
