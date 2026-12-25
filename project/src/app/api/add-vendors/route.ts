import { prisma } from "@/lib/prisma";
import { createHandler, ok } from "@/lib/api/handler";
import { orgData, orgWhere } from "@/lib/core/tenant";
import { validateRequiredPartyFields } from "@/lib/rates/parser";

export const POST = createHandler(
  { permission: "manage_vendors", errorMessage: "Failed to add vendor." },
  async ({ req, session }) => {
    const body = (await req.json()) as Record<string, string | undefined>;
    const missingErr = validateRequiredPartyFields(body);
    if (missingErr) return ok({ success: false, message: missingErr }, 400);

    const existing = await prisma.vendors.findFirst({ where: orgWhere(session, { CompanyName: body.companyname! }) });
    if (existing) return ok({ success: false, message: "Vendor already exists." }, 400);

    const vendor = await prisma.vendors.create({
      data: orgData(session, {
        CompanyName: body.companyname!,
        PersonName: body.personname!,
        Email: body.email || "",
        Phone: body.phone || "",
        Country: body.country!,
        State: body.state || "",
        City: body.city || "",
        Zip: body.zip || "",
        Address: body.address || "",
      }),
    });
    return ok({ success: true, message: "Vendor added successfully.", vendor });
  }
);
