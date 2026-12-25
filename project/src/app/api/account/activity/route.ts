import { Country } from "country-state-city";
import { prisma } from "@/lib/prisma";
import { createHandler, ok } from "@/lib/api/handler";
import { isSuperAdmin } from "@/lib/core/auth";
import { isPrivateIpAddress, lookupIpGeo, normalizeIpAddress, type IpGeoResult } from "@/lib/geo/ipLookup";

function resolveGeoDetails(metadata: unknown, ipAddress: string | null) {
  const meta = metadata && typeof metadata === "object" && !Array.isArray(metadata) ? (metadata as Record<string, unknown>) : null;
  const countryCode = typeof meta?.countryCode === "string" ? meta.countryCode.trim().toUpperCase() || null : null;
  const countryName = (typeof meta?.countryName === "string" ? meta.countryName.trim() : "") || (countryCode ? Country.getCountryByCode(countryCode)?.name || countryCode : null);
  const macAddress = typeof meta?.macAddress === "string" ? meta.macAddress.trim() || null : null;
  const cleanIp = normalizeIpAddress(ipAddress);
  const location = (typeof meta?.location === "string" ? meta.location.trim() : "") || countryName || (cleanIp && isPrivateIpAddress(cleanIp) ? "Local / Private Network" : cleanIp ? "Detected via IP" : "Unknown Location");
  return { location, countryCode, countryName, macAddress };
}

export const GET = createHandler(
  { auth: "session", errorMessage: "Unable to load login activity." },
  async ({ session, orgId, searchParams }) => {
    const scope = searchParams.get("scope") || "me";
    const statusFilter = searchParams.get("status") || "all";
    const q = (searchParams.get("q") || "").trim();
    const rawPage = Number(searchParams.get("page") || "1");
    const rawPageSize = Number(searchParams.get("pageSize") || "10");

    const pageSize = [10, 20, 50, 100].includes(rawPageSize) ? rawPageSize : 10;
    const requestedPage = Number.isInteger(rawPage) && rawPage > 0 ? rawPage : 1;
    const canViewOrg = session.orgRole === "OWNER" || isSuperAdmin(session);

    const where = {
      AND: [
        { action: statusFilter === "success" ? "login.success" : statusFilter === "failure" ? "login.failure" : { in: ["login.success", "login.failure"] } },
        scope === "org" && canViewOrg && orgId
          ? { organizationId: orgId }
          : { OR: [{ actorUserId: session.userId }, ...(session.email ? [{ actorEmail: session.email }] : [])] },
        q ? { OR: [{ actorEmail: { contains: q } }, { ipAddress: { contains: q } }, { userAgent: { contains: q } }] } : {},
      ],
    };

    const total = await prisma.auditLog.count({ where });
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const page = Math.min(requestedPage, totalPages);
    const logs = await prisma.auditLog.findMany({ where, orderBy: { createdAt: "desc" }, skip: (page - 1) * pageSize, take: pageSize });

    const resolvedRows = logs.map((row) => ({ row, geo: resolveGeoDetails(row.metadata, row.ipAddress), cleanIp: normalizeIpAddress(row.ipAddress) }));
    const ips = Array.from(new Set(resolvedRows.filter(({ geo, cleanIp }) => Boolean(cleanIp) && !isPrivateIpAddress(cleanIp!) && (!geo.countryCode || geo.location === "Detected via IP" || geo.location === "Unknown Location")).map(({ cleanIp }) => cleanIp!)));
    const ipGeoMap = new Map<string, IpGeoResult>();
    if (ips.length > 0) {
      for (const [ip, res] of await Promise.all(ips.map(async (ip) => [ip, await lookupIpGeo(ip)] as const))) {
        if (res) ipGeoMap.set(ip, res);
      }
    }

    return ok({
      success: true, canViewOrg, total, page, pageSize, totalPages,
      logs: resolvedRows.map(({ row, geo, cleanIp }) => {
        const ipGeo = cleanIp ? ipGeoMap.get(cleanIp) : undefined;
        return {
          id: String(row.id), action: row.action, actorEmail: row.actorEmail, ipAddress: row.ipAddress, userAgent: row.userAgent,
          location: geo.location !== "Detected via IP" && geo.location !== "Unknown Location" ? geo.location : ipGeo?.location || geo.location,
          countryCode: geo.countryCode || ipGeo?.countryCode || null,
          countryName: geo.countryName || ipGeo?.countryName || null,
          macAddress: geo.macAddress, createdAt: row.createdAt.toISOString(),
        };
      }),
    });
  }
);
