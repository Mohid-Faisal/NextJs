import { prisma } from "@/lib/prisma";
import { createHandler, ok } from "@/lib/api/handler";
import { orgWhere } from "@/lib/core/tenant";
import { parseListPaging } from "@/lib/core/format";
import { isExcelMime, parseRatesWorkbook, upsertRateFilename } from "@/lib/rates/parser";

export const POST = createHandler(
  { errorMessage: "Error processing file. Please ensure the Excel file has the correct format with 'Document', 'Non Document', 'FedEx Pak', or 'Envelope' sections." },
  async ({ req, session }) => {
    const formData = await req.formData();
    const file = formData.get("file") as File | null;
    const vendor = formData.get("vendor") as string | null;
    const service = formData.get("service") as string | null;

    if (!file || !vendor || !service) {
      return ok({ success: false, message: "Missing file, vendor name, or service" }, 400);
    }
    if (!isExcelMime(file)) {
      return ok({ success: false, message: "Invalid file type. Please upload an Excel file." }, 400);
    }

    const parsedRates = await parseRatesWorkbook(Buffer.from(await file.arrayBuffer()), vendor, service);
    if (parsedRates.length === 0) {
      return ok({
        success: false,
        message: "No valid rate data found in Excel file. Please ensure the file contains 'Document', 'Non Document', 'FedEx Pak', or 'Envelope' sections with proper headers.",
      }, 400);
    }

    await prisma.rate.deleteMany({ where: orgWhere(session, { vendor, service }) });
    await prisma.rate.createMany({
      data: parsedRates.map((r) => ({ ...r, organizationId: session.organizationId })),
      skipDuplicates: true,
    });
    await upsertRateFilename(session.organizationId, vendor, service, "rate", file.name);

    return ok({
      success: true,
      message: `Rate list uploaded successfully for ${vendor} - ${service}`,
      count: parsedRates.length,
      sampleData: parsedRates.slice(0, 3),
    });
  }
);

export const GET = createHandler(async ({ session, searchParams }) => {
  const vendor = searchParams.get("vendor");
  const service = searchParams.get("service");
  const docType = (searchParams.get("docType") || "").trim();
  const zoneFilter = (searchParams.get("zone") || "").trim();
  const search = searchParams.get("search")?.trim() || "";
  const isMatrix = searchParams.get("matrix") === "true";
  const { page, take: limit, skip } = parseListPaging(searchParams, 25);

  if (!service) return ok({ success: false, message: "Service is required", data: [], total: 0 });

  const numericFloat = search && /^\d+(\.\d+)?$/.test(search) ? parseFloat(search) : null;
  const numericInt = search && /^\d+$/.test(search) ? parseInt(search, 10) : null;

  const searchOr: Array<Record<string, unknown>> = search
    ? [
        { zone: { equals: search } },
        { zone: { contains: search } },
        { docType: { contains: search } },
        { vendor: { contains: search } },
        ...(numericFloat !== null ? [{ weight: { equals: numericFloat } }] : []),
        ...(numericInt !== null ? [{ price: { equals: numericInt } }] : []),
      ]
    : [];

  const where = orgWhere(session, {
    service,
    ...(vendor ? { vendor } : {}),
    ...(docType && docType !== "all" ? { docType } : {}),
    ...(zoneFilter && zoneFilter !== "all" ? { zone: zoneFilter } : {}),
    ...(searchOr.length > 0 ? { OR: searchOr } : {}),
  });

  const requestedSort = searchParams.get("sortField") || "";
  const sortOrder: "asc" | "desc" = searchParams.get("sortOrder") === "desc" ? "desc" : "asc";
  const orderBy =
    requestedSort === "vendor"
      ? [{ vendor: sortOrder }, { weight: "asc" as const }, { zone: "asc" as const }]
      : requestedSort === "zone"
        ? [{ zone: sortOrder }, { weight: "asc" as const }, { vendor: "asc" as const }]
        : requestedSort === "weight"
          ? [{ weight: sortOrder }, { zone: "asc" as const }, { vendor: "asc" as const }]
          : requestedSort === "price"
            ? [{ price: sortOrder }, { weight: "asc" as const }, { zone: "asc" as const }]
            : requestedSort === "docType"
              ? [{ docType: sortOrder }, { weight: "asc" as const }, { zone: "asc" as const }]
              : [{ vendor: "asc" as const }, { weight: "asc" as const }, { zone: "asc" as const }];

  const baseFilter = orgWhere(session, {
    service,
    ...(vendor ? { vendor } : {}),
  });

  if (isMatrix) {
    const [distinctDocTypes, distinctZones, rates] = await Promise.all([
      prisma.rate.findMany({ where: baseFilter, select: { docType: true }, distinct: ["docType"] }),
      prisma.rate.findMany({ where: baseFilter, select: { zone: true }, distinct: ["zone"] }),
      prisma.rate.findMany({
        where,
        orderBy: [{ docType: "asc" }, { weight: "asc" }, { zone: "asc" }],
        take: 5000,
      }),
    ]);
    return ok({
      success: rates.length > 0,
      data: rates,
      total: rates.length,
      page: 1,
      limit: rates.length,
      totalPages: 1,
      docTypes: distinctDocTypes.map((d) => d.docType).filter(Boolean),
      zones: distinctZones.map((z) => z.zone).filter(Boolean),
    });
  }

  const [distinctDocTypes, distinctZones, rates, total] = await Promise.all([
    prisma.rate.findMany({ where: baseFilter, select: { docType: true }, distinct: ["docType"] }),
    prisma.rate.findMany({ where: baseFilter, select: { zone: true }, distinct: ["zone"] }),
    prisma.rate.findMany({ skip, take: limit, where, orderBy }),
    prisma.rate.count({ where }),
  ]);

  const meta = {
    docTypes: distinctDocTypes.map((d) => d.docType).filter(Boolean),
    zones: distinctZones.map((z) => z.zone).filter(Boolean),
  };

  if (rates.length === 0) {
    return ok({
      success: false,
      message: vendor ? `No rates found for vendor: ${vendor} and service: ${service}` : `No rates found for service: ${service}`,
      data: [],
      total: 0,
      page,
      limit,
      totalPages: 0,
      ...meta,
    });
  }

  return ok({
    success: true,
    data: rates,
    total,
    page,
    limit,
    totalPages: Math.max(1, Math.ceil(total / limit)),
    ...meta,
  });
});

export const DELETE = createHandler({ errorMessage: "Failed to delete rates" }, async ({ req, session }) => {
  const { vendor, service } = (await req.json()) as { vendor?: string; service?: string };
  if (!vendor || !service) {
    return ok({ success: false, message: "Vendor and service are required for deletion" }, 400);
  }

  const [deleted] = await Promise.all([
    prisma.rate.deleteMany({ where: orgWhere(session, { vendor, service }) }),
    prisma.filename.deleteMany({ where: orgWhere(session, { vendor, service, fileType: "rate" }) }).catch(() => {}),
  ]);

  return ok({
    success: true,
    message: `Successfully deleted ${deleted.count} rates for ${vendor} - ${service}`,
    deletedCount: deleted.count,
  });
});
