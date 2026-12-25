import { prisma } from "@/lib/prisma";
import { createHandler, ok } from "@/lib/api/handler";
import { orgData, orgWhere } from "@/lib/core/tenant";

export const POST = createHandler(
  { permission: "view_config", errorMessage: "Error storing filename" },
  async ({ req, session }) => {
    const { filename, vendor, service } = (await req.json()) as { filename?: string; vendor?: string; service?: string };
    if (!filename || !vendor || !service) {
      return ok({ success: false, message: "Missing filename, vendor, or service" }, 400);
    }
    await prisma.filename.deleteMany({ where: orgWhere(session, { vendor, service }) });
    await prisma.filename.create({ data: orgData(session, { filename, vendor, service, fileType: "rate" }) });
    return ok({ success: true, message: "Filename stored successfully" });
  }
);

export const GET = createHandler(
  { permission: "view_config", errorMessage: "Error retrieving filename" },
  async ({ session, searchParams }) => {
    const vendor = searchParams.get("vendor");
    const service = searchParams.get("service");

    if (!vendor && !service) {
      const data = await prisma.filename.findMany({
        where: orgWhere(session, { fileType: "rate" }),
        orderBy: { vendor: "asc" },
      });
      return ok({ success: true, data });
    }
    if (!vendor || !service) {
      return ok({ success: false, message: "Both vendor and service are required when querying specific filename", data: null });
    }

    const data = await prisma.filename.findFirst({ where: orgWhere(session, { vendor, service, fileType: "rate" }) });
    return ok({ success: true, data });
  }
);
