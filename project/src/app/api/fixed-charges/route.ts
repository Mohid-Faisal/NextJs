import { prisma } from "@/lib/prisma";
import { createHandler, ok } from "@/lib/api/handler";
import { orgData, orgWhere } from "@/lib/core/tenant";
import { isExcelMime, parseFixedChargesWorkbook } from "@/lib/rates/parser";

export const GET = createHandler(
  { permission: "view_revenue", errorMessage: "Failed to fetch fixed charges data" },
  async ({ session, searchParams }) => {
    const weight = searchParams.get("weight");
    const data = await prisma.fixedCharge.findMany({
      where: orgWhere(session, weight ? { weight: parseFloat(weight) } : {}),
      orderBy: { weight: "asc" },
    });
    return ok({ success: true, data, count: data.length });
  }
);

export const POST = createHandler(
  { permission: "manage_billing", errorMessage: "Failed to create fixed charge data" },
  async ({ req, session }) => {
    if (req.headers.get("content-type")?.includes("multipart/form-data")) {
      const file = (await req.formData()).get("file") as File | null;
      if (!file) return ok({ success: false, message: "File is required" }, 400);
      if (!isExcelMime(file)) return ok({ success: false, message: "Invalid file type. Please upload an Excel file." }, 400);

      const rows = await parseFixedChargesWorkbook(Buffer.from(await file.arrayBuffer()));
      if (rows.length === 0) return ok({ success: false, message: "No valid data found in the Excel file" }, 400);

      const results = [];
      for (const r of rows) {
        try {
          results.push(await prisma.fixedCharge.create({ data: orgData(session, { weight: r.weight, fixedCharge: r.fixedCharge }) }));
        } catch (err) {
          console.error(`Error creating fixed charge for weight ${r.weight}:`, err);
        }
      }
      return ok({ success: true, message: `Successfully processed ${results.length} fixed charge entries`, data: results, count: results.length });
    }

    const { weight, fixedCharge } = (await req.json()) as { weight?: unknown; fixedCharge?: unknown };
    if (weight === undefined || weight === null || weight === "" || fixedCharge === undefined || fixedCharge === null || fixedCharge === "") {
      return ok({ success: false, message: "Weight and fixedCharge are required" }, 400);
    }
    const numWeight = parseFloat(String(weight));
    const numCharge = parseFloat(String(fixedCharge));
    if (Number.isNaN(numWeight) || Number.isNaN(numCharge)) {
      return ok({ success: false, message: "Weight and fixedCharge must be valid numbers" }, 400);
    }

    const data = await prisma.fixedCharge.create({ data: orgData(session, { weight: numWeight, fixedCharge: numCharge }) });
    return ok({ success: true, message: "Fixed charge created successfully", data });
  }
);

export const PUT = createHandler(
  { permission: "manage_billing", errorMessage: "Failed to update fixed charge" },
  async ({ req, session }) => {
    const { id, weight, fixedCharge } = (await req.json()) as { id?: unknown; weight?: unknown; fixedCharge?: unknown };
    if (!id) return ok({ success: false, message: "ID is required for update" }, 400);

    const idNum = parseInt(String(id), 10);
    const existing = await prisma.fixedCharge.findFirst({ where: orgWhere(session, { id: idNum }) });
    if (!existing) return ok({ success: false, message: "Fixed charge not found" }, 404);

    const data = await prisma.fixedCharge.update({
      where: { id: idNum },
      data: {
        weight: weight !== undefined && weight !== null && weight !== "" ? parseFloat(String(weight)) : undefined,
        fixedCharge: fixedCharge !== undefined && fixedCharge !== null && fixedCharge !== "" ? parseFloat(String(fixedCharge)) : undefined,
      },
    });
    return ok({ success: true, message: "Fixed charge updated successfully", data });
  }
);

export const DELETE = createHandler(
  { permission: "manage_billing", errorMessage: "Failed to delete fixed charge" },
  async ({ session, searchParams }) => {
    const id = searchParams.get("id");
    if (!id) return ok({ success: false, message: "ID is required for deletion" }, 400);

    const idNum = parseInt(id, 10);
    const existing = await prisma.fixedCharge.findFirst({ where: orgWhere(session, { id: idNum }) });
    if (!existing) return ok({ success: false, message: "Fixed charge not found" }, 404);

    await prisma.fixedCharge.delete({ where: { id: idNum } });
    return ok({ success: true, message: "Fixed charge deleted successfully" });
  }
);
