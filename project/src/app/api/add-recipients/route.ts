import { prisma } from "@/lib/prisma";
import { createHandler, ok } from "@/lib/api/handler";
import { orgData, orgWhere } from "@/lib/core/tenant";
import { checkRemoteArea } from "@/lib/server/ledger";
import { formatRemoteCompanies, parseFlexibleBody, validateRequiredPartyFields } from "@/lib/rates/parser";

export const POST = createHandler({ errorMessage: "Failed to add recipient." }, async ({ req, session }) => {
  const body = await parseFlexibleBody(req);
  const missingErr = validateRequiredPartyFields(body);
  if (missingErr) return ok({ success: false, message: missingErr }, 400);

  const companyname = String(body.companyname);
  const personname = String(body.personname);
  const country = String(body.country);
  const city = body.city != null ? String(body.city) : undefined;
  const zip = body.zip != null ? String(body.zip) : undefined;

  const existing = await prisma.recipients.findFirst({ where: orgWhere(session, { CompanyName: companyname }) });
  if (existing) return ok({ success: false, message: "Recipient already exists." }, 400);

  const remote = await checkRemoteArea(prisma, country, city, zip, session.organizationId);

  const recipient = await prisma.recipients.create({
    data: orgData(session, {
      CompanyName: companyname,
      PersonName: personname,
      Email: (body.email as string) || "",
      Phone: (body.phone as string) || "",
      Country: country,
      State: (body.state as string) || "",
      City: city || "",
      Zip: zip || "",
      Address: (body.address as string) || "",
      isRemoteArea: remote.isRemote,
      remoteAreaCompanies: formatRemoteCompanies(remote.companies) as never,
    }),
  });

  return ok({ success: true, message: "Recipient added successfully.", recipient });
});
