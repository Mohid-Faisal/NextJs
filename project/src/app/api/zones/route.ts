import { prisma } from "@/lib/prisma";
import { createHandler, ok } from "@/lib/api/handler";
import { orgWhere } from "@/lib/core/tenant";
import { isExcelMime, parseZonesWorkbook, upsertRateFilename } from "@/lib/rates/parser";

export const POST = createHandler({ errorMessage: "Error processing file" }, async ({ req, session }) => {
  const formData = await req.formData();
  const file = formData.get("file") as File | null;
  const service = formData.get("service") as string | null;
  if (!file || !service) return ok({ success: false, message: "Missing file or service" }, 400);
  if (!isExcelMime(file)) return ok({ success: false, message: "Invalid file type. Please upload an Excel file." }, 400);

  const svc = service.toLowerCase();
  const parsedZones = await parseZonesWorkbook(Buffer.from(await file.arrayBuffer()), service);

  await prisma.zone.deleteMany({ where: orgWhere(session, { service: svc }) });
  await prisma.zone.createMany({
    data: parsedZones.map((z) => ({ ...z, organizationId: session.organizationId })),
    skipDuplicates: true,
  });

  const now = new Date();
  await prisma.zoneUpload
    .upsert({
      where: { organizationId_service: { organizationId: session.organizationId, service: svc } },
      update: { uploadedAt: now },
      create: { organizationId: session.organizationId, service: svc, uploadedAt: now },
    })
    .catch(() => {});
  await upsertRateFilename(session.organizationId, "", svc, "zone", file.name, now);

  return ok({ success: true, message: `Zone list uploaded successfully for ${service}`, count: parsedZones.length });
});

export const GET = createHandler(async ({ session, searchParams }) => {
  const service = searchParams.get("service");
  if (!service) return ok({ success: false, message: "Service not specified", data: [] });

  const svc = service.toLowerCase();
  const [zones, vendorRows, uploadRes, fileRes] = await Promise.all([
    prisma.zone.findMany({ where: orgWhere(session, { service: svc }) }),
    prisma.rate.findMany({ where: orgWhere(session, { service: svc }), select: { vendor: true }, distinct: ["vendor"] }),
    prisma.zoneUpload.findUnique({ where: { organizationId_service: { organizationId: session.organizationId, service: svc } }, select: { uploadedAt: true } }).catch(() => null),
    prisma.filename.findFirst({ where: orgWhere(session, { service: svc, fileType: "zone" }), select: { filename: true, uploadedAt: true } }).catch(() => null),
  ]);

  if (zones.length === 0) return ok({ success: false, message: "No zones found for service", data: [] });

  const vendors = vendorRows.map((v) => v.vendor);
  const uploadedAt = fileRes?.uploadedAt ?? uploadRes?.uploadedAt ?? null;
  const filename = fileRes?.filename ?? null;

  return ok({
    success: true,
    data: zones.map((z) => ({ ...z, vendors, uploadedAt, filename })),
    vendors,
  });
});

export const DELETE = createHandler({ errorMessage: "Error deleting zone data" }, async ({ session, searchParams }) => {
  const service = searchParams.get("service");
  if (!service) return ok({ success: false, message: "Service not specified" }, 400);

  const svc = service.toLowerCase();
  const [deleted] = await Promise.all([
    prisma.zone.deleteMany({ where: orgWhere(session, { service: svc }) }),
    prisma.zoneUpload.deleteMany({ where: orgWhere(session, { service: svc }) }).catch(() => {}),
    prisma.filename.deleteMany({ where: orgWhere(session, { service: svc, fileType: "zone" }) }).catch(() => {}),
  ]);

  return ok({ success: true, message: `Successfully deleted all zone data for ${service}`, deletedCount: deleted.count });
});
