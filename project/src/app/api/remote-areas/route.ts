import { prisma } from "@/lib/prisma";
import { createHandler, ok } from "@/lib/api/handler";
import { orgWhere } from "@/lib/core/tenant";
import { EXCEL_MIME_TYPES, parseRemoteAreaFile } from "@/lib/rates/parser";

export const POST = createHandler({ errorMessage: "Failed to process file" }, async ({ req, session }) => {
  const formData = await req.formData();
  const file = formData.get("file") as File | null;
  if (!file) return ok({ success: false, message: "Missing file" }, 400);

  const filename = file.name;
  const isPdf = file.type === "application/pdf" || /\.pdf$/i.test(filename);
  const isExcel = EXCEL_MIME_TYPES.includes(file.type) || /\.(xlsx|xls)$/i.test(filename);
  const isCsv = file.type === "text/csv" || /\.csv$/i.test(filename);
  if (!isPdf && !isExcel && !isCsv) {
    return ok({ success: false, message: "Invalid file type. Please upload an Excel (.xlsx, .xls), CSV (.csv) or PDF file." }, 400);
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const { company, entries } = await parseRemoteAreaFile(buffer, filename, { isPdf, isCsv });
  if (entries.length === 0) {
    return ok({ success: false, message: "No valid remote area data found in file. For PDFs, use a DHL-style list (country names with zip codes or city names)." }, 400);
  }

  const uniqueCompanies = Array.from(new Set(entries.map((a) => a.company).filter(Boolean)));
  if (uniqueCompanies.length === 0) uniqueCompanies.push(company);

  await prisma.remoteArea.deleteMany({ where: orgWhere(session, { company: { in: uniqueCompanies } }) });
  for (let i = 0; i < entries.length; i += 1000) {
    await prisma.remoteArea.createMany({
      data: entries.slice(i, i + 1000).map((a) => ({ ...a, organizationId: session.organizationId })),
      skipDuplicates: true,
    });
  }

  return ok({
    success: true,
    message: `Successfully uploaded ${entries.length} remote area entries for ${uniqueCompanies.join(", ")}.`,
    count: entries.length,
    filename,
  });
});

export const GET = createHandler({ errorMessage: "Failed to fetch remote areas" }, async ({ session, searchParams }) => {
  const company = searchParams.get("company");
  const data = await prisma.remoteArea.findMany({
    where: orgWhere(session, company ? { company } : {}),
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
