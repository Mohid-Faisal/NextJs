import { prisma } from "@/lib/prisma";
import { createHandler, ok } from "@/lib/api/handler";
import { orgWhere } from "@/lib/core/tenant";
import { isExcelMime, parseZonesWorkbook, upsertRateFilename } from "@/lib/rates/parser";
import { deduplicateParsedZones } from "@/lib/rates/zonesAndRatesUtils";
import {
  ensureZoneIsActiveColumn,
  normalizeZoneActive,
  ZONE_SELECT_BASE,
  ZONE_SELECT_WITH_ACTIVE,
} from "@/lib/rates/zoneSchemaGuard";

export const POST = createHandler({ errorMessage: "Error processing file" }, async ({ req, session }) => {
  const formData = await req.formData();
  const file = formData.get("file") as File | null;
  const service = formData.get("service") as string | null;
  if (!file || !service) return ok({ success: false, message: "Missing file or service" }, 400);
  if (!isExcelMime(file)) return ok({ success: false, message: "Invalid file type. Please upload an Excel file." }, 400);

  const svc = service.toLowerCase();
  const [rawParsedZones, hasIsActive] = await Promise.all([
    parseZonesWorkbook(Buffer.from(await file.arrayBuffer()), service),
    ensureZoneIsActiveColumn(),
  ]);
  const { unique: parsedZones, skippedCount } = deduplicateParsedZones(rawParsedZones);

  await prisma.zone.deleteMany({ where: orgWhere(session, { service: svc }) });
  await prisma.zone.createMany({
    data: parsedZones.map((z) => ({
      ...z,
      organizationId: session.organizationId,
      ...(hasIsActive ? { isActive: true } : {}),
    })),
    skipDuplicates: true,
  });

  const now = new Date();
  await Promise.all([
    prisma.zoneUpload
      .upsert({
        where: { organizationId_service: { organizationId: session.organizationId, service: svc } },
        update: { uploadedAt: now },
        create: { organizationId: session.organizationId, service: svc, uploadedAt: now },
      })
      .catch(() => {}),
    upsertRateFilename(session.organizationId, "", svc, "zone", file.name, now),
  ]);

  return ok({
    success: true,
    message:
      skippedCount > 0
        ? `Zone list uploaded for ${service} (${skippedCount} duplicate country row${skippedCount === 1 ? "" : "s"} skipped)`
        : `Zone list uploaded successfully for ${service}`,
    count: parsedZones.length,
    skippedDuplicates: skippedCount,
    filename: file.name,
  });
});

export const GET = createHandler(async ({ session, searchParams }) => {
  const service = searchParams.get("service");
  if (!service) return ok({ success: false, message: "Service not specified", data: [] });

  const hasIsActive = await ensureZoneIsActiveColumn();
  const svc = service.toLowerCase();
  const paginated = searchParams.get("paginated") === "true";
  const zoneFilter = (searchParams.get("zone") || "").trim();
  const statusFilter = (searchParams.get("status") || "").trim().toLowerCase();
  const search = (searchParams.get("search") || "").trim();

  const where = orgWhere(session, {
    service: svc,
    ...(zoneFilter && zoneFilter !== "all" ? { zone: zoneFilter } : {}),
    ...(hasIsActive && statusFilter === "active"
      ? { isActive: true }
      : hasIsActive && statusFilter === "inactive"
        ? { isActive: false }
        : {}),
    ...(search
      ? {
          OR: [
            { code: { contains: search } },
            { country: { contains: search } },
            { zone: { contains: search } },
            { phoneCode: { contains: search } },
          ],
        }
      : {}),
  });

  const metaPromises = [
    prisma.rate.findMany({ where: orgWhere(session, { service: svc }), select: { vendor: true }, distinct: ["vendor"] }),
    prisma.zoneUpload.findUnique({ where: { organizationId_service: { organizationId: session.organizationId, service: svc } }, select: { uploadedAt: true } }).catch(() => null),
    prisma.filename.findFirst({ where: orgWhere(session, { service: svc, fileType: "zone" }), select: { filename: true, uploadedAt: true } }).catch(() => null),
    prisma.zone.findMany({ where: orgWhere(session, { service: svc }), select: { zone: true }, distinct: ["zone"] }),
  ] as const;

  if (!hasIsActive && statusFilter === "inactive") {
    const [vendorRows, uploadRes, fileRes, distinctZones] = await Promise.all(metaPromises);
    const vendors = vendorRows.map((v) => v.vendor);
    const uploadedAt = fileRes?.uploadedAt ?? uploadRes?.uploadedAt ?? null;
    const filename = fileRes?.filename ?? null;
    const availableZoneBuckets = distinctZones.map((z) => z.zone).filter(Boolean);
    if (paginated) {
      const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10) || 1);
      const limit = Math.min(200, Math.max(1, parseInt(searchParams.get("limit") || "25", 10) || 25));
      return ok({
        success: true,
        data: [],
        vendors,
        availableZones: availableZoneBuckets,
        uploadedAt,
        filename,
        total: 0,
        page,
        limit,
        totalPages: 1,
      });
    }
    return ok({ success: false, message: "No zones found for service", data: [], availableZones: availableZoneBuckets });
  }

  if (paginated) {
    const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10) || 1);
    const limit = Math.min(200, Math.max(1, parseInt(searchParams.get("limit") || "25", 10) || 25));
    const skip = (page - 1) * limit;
    const requestedSort = searchParams.get("sortField") || "country";
    const sortOrder: "asc" | "desc" = searchParams.get("sortOrder") === "desc" ? "desc" : "asc";
    const orderBy =
      requestedSort === "code"
        ? { code: sortOrder }
        : requestedSort === "zone"
          ? { zone: sortOrder }
          : requestedSort === "phoneCode"
            ? { phoneCode: sortOrder }
            : hasIsActive && requestedSort === "isActive"
              ? { isActive: sortOrder }
              : { country: sortOrder };

    const [vendorRows, uploadRes, fileRes, distinctZones, zones, total] = await Promise.all([
      ...metaPromises,
      hasIsActive
        ? prisma.zone
            .findMany({
              where,
              select: ZONE_SELECT_WITH_ACTIVE,
              orderBy,
              skip,
              take: limit,
            })
            .then((rows) => rows.map(normalizeZoneActive))
        : prisma.zone
            .findMany({
              where,
              select: ZONE_SELECT_BASE,
              orderBy,
              skip,
              take: limit,
            })
            .then((rows) => rows.map(normalizeZoneActive)),
      prisma.zone.count({ where }),
    ]);

    const vendors = vendorRows.map((v) => v.vendor);
    const uploadedAt = fileRes?.uploadedAt ?? uploadRes?.uploadedAt ?? null;
    const filename = fileRes?.filename ?? null;
    const availableZoneBuckets = distinctZones.map((z) => z.zone).filter(Boolean);

    return ok({
      success: true,
      data: zones.map((z) => ({ ...z, vendors, uploadedAt, filename })),
      vendors,
      availableZones: availableZoneBuckets,
      uploadedAt,
      filename,
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    });
  }

  const [vendorRows, uploadRes, fileRes, distinctZones, zones] = await Promise.all([
    ...metaPromises,
    hasIsActive
      ? prisma.zone.findMany({ where, select: ZONE_SELECT_WITH_ACTIVE }).then((rows) => rows.map(normalizeZoneActive))
      : prisma.zone.findMany({ where, select: ZONE_SELECT_BASE }).then((rows) => rows.map(normalizeZoneActive)),
  ]);

  const vendors = vendorRows.map((v) => v.vendor);
  const uploadedAt = fileRes?.uploadedAt ?? uploadRes?.uploadedAt ?? null;
  const filename = fileRes?.filename ?? null;
  const availableZoneBuckets = distinctZones.map((z) => z.zone).filter(Boolean);

  if (zones.length === 0) return ok({ success: false, message: "No zones found for service", data: [], availableZones: availableZoneBuckets });

  return ok({
    success: true,
    data: zones.map((z) => ({ ...z, vendors, uploadedAt, filename })),
    vendors,
    availableZones: availableZoneBuckets,
    uploadedAt,
    filename,
  });
});

export const DELETE = createHandler({ errorMessage: "Error deleting zone data" }, async ({ session, searchParams }) => {
  const service = searchParams.get("service");
  if (!service) return ok({ success: false, message: "Service not specified" }, 400);

  const svc = service.toLowerCase();
  const zone = (searchParams.get("zone") || "").trim();

  if (zone) {
    const deleted = await prisma.zone.deleteMany({
      where: orgWhere(session, { service: svc, zone }),
    });
    return ok({
      success: true,
      message: `Deleted ${deleted.count} ${deleted.count === 1 ? "country" : "countries"} from "${zone}" (${service}).`,
      deletedCount: deleted.count,
    });
  }

  const [deleted] = await Promise.all([
    prisma.zone.deleteMany({ where: orgWhere(session, { service: svc }) }),
    prisma.zoneUpload.deleteMany({ where: orgWhere(session, { service: svc }) }).catch(() => {}),
    prisma.filename.deleteMany({ where: orgWhere(session, { service: svc, fileType: "zone" }) }).catch(() => {}),
  ]);

  return ok({ success: true, message: `Successfully deleted all zone data for ${service}`, deletedCount: deleted.count });
});
