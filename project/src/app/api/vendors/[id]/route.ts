import { prisma } from "@/lib/prisma";
import { createHandler, fail, ok } from "@/lib/api/handler";
import { orgWhere } from "@/lib/core/tenant";
import { mapPartyFields, requirePasswordConfirmed, type PartyBaseBody } from "@/lib/rates/parser";

export const GET = createHandler({ permission: "view_vendors", parseIdParam: "id" }, async ({ session, id }) => {
  const vendor = await prisma.vendors.findFirst({ where: orgWhere(session, { id }) });
  return vendor ? ok({ vendor }) : fail("Vendor not found", 404);
});

export const PUT = createHandler({ permission: "manage_vendors", parseIdParam: "id" }, async ({ req, session, id }) => {
  if (!(await prisma.vendors.findFirst({ where: orgWhere(session, { id }) }))) return fail("Vendor not found", 404);
  const vendor = await prisma.vendors.update({ where: { id }, data: mapPartyFields((await req.json()) as PartyBaseBody) });
  return ok({ success: true, message: "Vendor updated successfully", vendor });
});

export const DELETE = createHandler({ permission: "manage_vendors", parseIdParam: "id" }, async ({ req, session, id }) => {
  await requirePasswordConfirmed(req, session);
  if (!(await prisma.vendors.findFirst({ where: orgWhere(session, { id }) }))) return fail("Vendor not found", 404);
  await prisma.vendors.delete({ where: { id } });
  return ok({ success: true, message: "Vendor deleted successfully" });
});
