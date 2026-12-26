import { prisma } from "@/lib/prisma";
import { createHandler, ok } from "@/lib/api/handler";
import { orgWhere } from "@/lib/core/tenant";
import { EXCEL_MIME_TYPES, parseRemoteAreaFile } from "@/lib/rates/parser";

export const POST = createHandler({ errorMessage: "Failed to process file" }, async ({ req, session }) => {
  const formData = await req.formData();
  const file = formData.get("file") as File | null;
  const companyOverride = String(formData.get("companyOverride") || "").trim();
  const uploadMode =
    String(formData.get("mode") || "replace").toLowerCase() === "append"
      ? "append"
      : "replace";

  if (!file) return ok({ success: false, message: "Missing file" }, 400);

  const filename = file.name;
  const isPdf = file.type === "application/pdf" || /\.pdf$/i.test(filename);
  const isExcel = EXCEL_MIME_TYPES.includes(file.type) || /\.(xlsx|xls)$/i.test(filename);
  const isCsv = file.type === "text/csv" || /\.csv$/i.test(filename);
  if (!isPdf && !isExcel && !isCsv) {
    return ok(
      {
        success: false,
        message: "Invalid file type. Please upload an Excel (.xlsx, .xls), CSV (.csv) or PDF file.",
      },
      400
    );
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const parsed = await parseRemoteAreaFile(buffer, filename, { isPdf, isCsv });
  const company = companyOverride || parsed.company;
  const entries = companyOverride
    ? parsed.entries.map((a) => ({ ...a, company: companyOverride }))
    : parsed.entries;

  if (entries.length === 0) {
    return ok(
      {
        success: false,
        message: "No valid remote area data found in file. For PDFs, use a DHL-style list (country names with zip codes or city names).",
      },
      400
    );
  }

  const uniqueCompanies = Array.from(new Set(entries.map((a) => a.company).filter(Boolean)));
  if (uniqueCompanies.length === 0) uniqueCompanies.push(company);

  if (uploadMode === "replace") {
    await prisma.remoteArea.deleteMany({
      where: orgWhere(session, { company: { in: uniqueCompanies } }),
    });
  }

  for (let i = 0; i < entries.length; i += 1000) {
    await prisma.remoteArea.createMany({
      data: entries.slice(i, i + 1000).map((a) => ({ ...a, organizationId: session.organizationId })),
      skipDuplicates: true,
    });
  }

  return ok({
    success: true,
    message: `Successfully ${uploadMode === "append" ? "appended" : "uploaded"} ${entries.length} remote area entries for ${uniqueCompanies.join(", ")}.`,
    count: entries.length,
    companies: uniqueCompanies,
    mode: uploadMode,
    filename,
  });
});

export const GET = createHandler({ errorMessage: "Failed to fetch remote areas" }, async ({ session, searchParams }) => {
  const company = (searchParams.get("company") || "").trim();
  const country = (searchParams.get("country") || "").trim();
  const entryType = (searchParams.get("entryType") || "all").trim();
  const search = (searchParams.get("search") || "").trim();
  const paginated =
    searchParams.get("paginated") === "true" ||
    searchParams.has("page") ||
    searchParams.has("limit");

  const where: any = orgWhere(session, {});
  const andClauses: any[] = [];

  if (company) where.company = company;
  if (country) where.country = country;
  if (entryType === "city") {
    andClauses.push({ city: { not: null } }, { city: { not: "" } });
  } else if (entryType === "postal") {
    andClauses.push({ OR: [{ city: null }, { city: "" }] });
  }
  if (search) {
    andClauses.push({
      OR: [
        { company: { contains: search } },
        { country: { contains: search } },
        { iataCode: { contains: search } },
        { city: { contains: search } },
        { low: { contains: search } },
        { high: { contains: search } },
      ],
    });
  }
  if (andClauses.length > 0) where.AND = andClauses;

  if (paginated) {
    const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10) || 1);
    const rawLimit = parseInt(searchParams.get("limit") || "25", 10) || 25;
    const limit = Math.min(200, Math.max(1, rawLimit));
    const skip = (page - 1) * limit;

    const allowedSortFields = new Set([
      "company",
      "country",
      "iataCode",
      "low",
      "high",
      "city",
      "uploadedAt",
    ]);
    const requestedSort = searchParams.get("sortField") || "uploadedAt";
    const sortField = allowedSortFields.has(requestedSort) ? requestedSort : "uploadedAt";
    const sortOrder = searchParams.get("sortOrder") === "asc" ? "asc" : "desc";

    const [rows, total] = await Promise.all([
      prisma.remoteArea.findMany({
        where,
        orderBy: { [sortField]: sortOrder },
        skip,
        take: limit,
      }),
      prisma.remoteArea.count({ where }),
    ]);

    return ok({
      success: true,
      data: rows,
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    });
  }

  const data = await prisma.remoteArea.findMany({
    where,
    orderBy: { uploadedAt: "desc" },
  });
  return ok({ success: true, data });
});

export const DELETE = createHandler({ errorMessage: "Failed to delete remote areas" }, async ({ session, searchParams }) => {
  const company = searchParams.get("company");
  await prisma.remoteArea.deleteMany({ where: orgWhere(session, company ? { company } : {}) });
  return ok({
    success: true,
    message: company
      ? `Remote area data for "${company}" has been deleted successfully.`
      : "All remote area data for your organization has been deleted successfully.",
  });
});
