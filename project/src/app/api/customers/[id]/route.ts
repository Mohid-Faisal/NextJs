import { prisma } from "@/lib/prisma";
import { createHandler, fail, ok } from "@/lib/api/handler";
import { orgWhere } from "@/lib/core/tenant";
import { mapPartyFields, requirePasswordConfirmed, type PartyBaseBody } from "@/lib/rates/parser";

type CustomerUpdateBody = PartyBaseBody & {
  documenttype?: string; documentnumber?: string; documentexpiry?: string; activestatus?: string;
};

export const GET = createHandler({ permission: "view_customers", parseIdParam: "id" }, async ({ session, id }) => {
  const customer = await prisma.customers.findFirst({ where: orgWhere(session, { id }) });
  return customer ? ok({ customer }) : fail("Customer not found", 404);
});

export const PUT = createHandler({ permission: "manage_customers", parseIdParam: "id" }, async ({ req, session, id }) => {
  if (!(await prisma.customers.findFirst({ where: orgWhere(session, { id }) }))) return fail("Customer not found", 404);
  const formString = (await req.formData()).get("form") as string | null;
  if (!formString) return fail("Form data is required", 400);
  const body = JSON.parse(formString) as CustomerUpdateBody;
  const customer = await prisma.customers.update({
    where: { id },
    data: {
      ...mapPartyFields(body),
      DocumentType: body.documenttype,
      DocumentNumber: body.documentnumber,
      DocumentExpiry: body.documentexpiry,
      ActiveStatus: body.activestatus,
    },
  });
  return ok({ success: true, message: "Customer updated successfully", customer });
});

export const DELETE = createHandler({ permission: "manage_customers", parseIdParam: "id" }, async ({ req, session, id }) => {
  await requirePasswordConfirmed(req, session);
  if (!(await prisma.customers.findFirst({ where: orgWhere(session, { id }) }))) return fail("Customer not found", 404);
  await prisma.customers.delete({ where: { id } });
  return ok({ success: true, message: "Customer deleted successfully" });
});

export const PATCH = createHandler(
  { permission: "manage_customers", parseIdParam: "id", errorMessage: "Failed to update customer" },
  async ({ req, session, id }) => {
    if (!(await prisma.customers.findFirst({ where: orgWhere(session, { id }) }))) {
      return ok({ success: false, message: "Customer not found" }, 404);
    }
    const { Address, City, State, Country, Zip } = (await req.json()) as Record<string, string | undefined>;
    const customer = await prisma.customers.update({ where: { id }, data: { Address, City, State, Country, Zip } });
    return ok({ success: true, customer });
  }
);
