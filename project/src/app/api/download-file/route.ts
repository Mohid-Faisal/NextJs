import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { createHandler, fail } from "@/lib/api/handler";
import { orgWhere } from "@/lib/core/tenant";
import { ZONE_SELECT_BASE } from "@/lib/rates/zoneSchemaGuard";

const msgFail = (message: string, status: number) => fail(message, status, { message });

export const GET = createHandler(
  { auth: "session", errorMessage: "Error downloading file" },
  async ({ session, searchParams }) => {
    const filename = searchParams.get("filename");
    const service = searchParams.get("service");
    if (!filename || !service) return msgFail("Filename and service are required", 400);

    const fileRecord = await prisma.filename.findFirst({
      where: orgWhere(session, { filename, service: service.toLowerCase() }),
    });
    if (!fileRecord) return msgFail("File not found in database", 404);

    const zoneData = await prisma.zone.findMany({
      where: orgWhere(session, { service: service.toLowerCase() }),
      select: ZONE_SELECT_BASE,
    });
    if (zoneData.length === 0) return msgFail("No zone data found for this service", 404);

    const csvContent = [
      "Code,Country,Zone,Phone Code",
      ...zoneData.map((z) => `${z.code || ""},${z.country},${z.zone},${(z as { phoneCode?: string }).phoneCode || ""}`),
    ].join("\n");

    return new NextResponse(csvContent, {
      headers: {
        "Content-Type": "text/csv",
        "Content-Disposition": `attachment; filename="${filename.replace(/\.(xlsx|xls)$/, ".csv")}"`,
      },
    });
  }
);
