import { prisma } from "@/lib/prisma";
import { createHandler, fail, ok } from "@/lib/api/handler";
import { orgData, orgWhere } from "@/lib/core/tenant";

export const GET = createHandler({ errorMessage: "Failed to fetch vendor services" }, async ({ session }) =>
  ok(await prisma.vendorservice.findMany({ where: orgWhere(session), orderBy: [{ vendor: "asc" }, { service: "asc" }] }))
);

export const POST = createHandler({ errorMessage: "Failed to create vendor service" }, async ({ req, session }) => {
  const { vendor, service } = (await req.json()) as { vendor?: string; service?: string };
  if (!vendor || !service) return fail("Vendor and service are required", 400);

  const existing = await prisma.vendorservice.findFirst({ where: orgWhere(session, { vendor, service }) });
  if (existing) return fail("This vendor-service combination already exists", 400);

  return ok(await prisma.vendorservice.create({ data: orgData(session, { vendor, service }) }));
});

export const DELETE = createHandler({ errorMessage: "Failed to delete vendor service" }, async ({ session, searchParams }) => {
  const id = searchParams.get("id");
  if (!id) return fail("ID is required", 400);

  const idNum = parseInt(id, 10);
  const record = await prisma.vendorservice.findFirst({ where: orgWhere(session, { id: idNum }) });
  if (!record) return fail("Vendor service not found", 404);

  await Promise.all([
    prisma.rate.deleteMany({
      where: orgWhere(session, { vendor: { equals: record.vendor }, service: { equals: record.service } }),
    }),
    prisma.filename
      .deleteMany({
        where: orgWhere(session, { vendor: { equals: record.vendor }, service: { equals: record.service }, fileType: "rate" }),
      })
      .catch(() => {}),
  ]);

  await prisma.vendorservice.delete({ where: { id: idNum } });
  return ok({ success: true });
});
