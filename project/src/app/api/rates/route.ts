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
  const search = searchParams.get("search")?.trim() || "";
  const { page, take: limit, skip } = parseListPaging(searchParams, 10);

  if (!service) return ok({ success: false, message: "Service is required", data: [], total: 0 });

  const where = orgWhere(session, {
    service,
    ...(vendor ? { vendor } : {}),
    ...(search
      ? {
          OR: [
            { zone: { equals: search } },
            { zone: { contains: search } },
            { weight: { equals: parseFloat(search) || 0 } },
            { price: { equals: parseInt(search, 10) || 0 } },
            { docType: { contains: search } },
            { vendor: { contains: search } },
          ],
        }
      : {}),
  });

  const [rates, total] = await Promise.all([
    prisma.rate.findMany({ skip, take: limit, where, orderBy: [{ vendor: "asc" }, { weight: "asc" }, { zone: "asc" }] }),
    prisma.rate.count({ where }),
  ]);

  if (rates.length === 0) {
    return ok({
      success: false,
      message: vendor ? `No rates found for vendor: ${vendor} and service: ${service}` : `No rates found for service: ${service}`,
      data: [],
      total: 0,
    });
  }

  return ok({ success: true, data: rates, total, page, limit, totalPages: Math.ceil(total / limit) });
});

export const DELETE = createHandler({ errorMessage: "Failed to delete rates" }, async ({ req, session }) => {
  const { vendor, service } = (await req.json()) as { vendor?: string; service?: string };
  if (!vendor || !service) {
    return ok({ success: false, message: "Vendor and service are required for deletion" }, 400);
  }

  const deleted = await prisma.rate.deleteMany({ where: orgWhere(session, { vendor, service }) });
  await prisma.filename.deleteMany({ where: orgWhere(session, { vendor, service, fileType: "rate" }) }).catch(() => {});

  return ok({
    success: true,
    message: `Successfully deleted ${deleted.count} rates for ${vendor} - ${service}`,
    deletedCount: deleted.count,
  });
});
