import { prisma } from "@/lib/prisma";
import { createHandler, fail, ok } from "@/lib/api/handler";
import { orgWhere } from "@/lib/core/tenant";
import { checkRemoteArea } from "@/lib/server/ledger";
import { formatRemoteCompanies, mapPartyFields, requirePasswordConfirmed, type PartyBaseBody } from "@/lib/rates/parser";

export const GET = createHandler({ parseIdParam: "id" }, async ({ session, id }) => {
  const recipient = await prisma.recipients.findFirst({ where: orgWhere(session, { id }) });
  return recipient ? ok({ recipient }) : fail("Recipient not found", 404);
});

export const PUT = createHandler({ parseIdParam: "id" }, async ({ req, session, id }) => {
  const body = (await req.json()) as PartyBaseBody;
  const existing = await prisma.recipients.findFirst({ where: orgWhere(session, { id }) });
  if (!existing) return fail("Recipient not found", 404);

  const remote = await checkRemoteArea(
    prisma, body.country || existing.Country || "",
    body.city !== undefined ? body.city : existing.City,
    body.zip !== undefined ? body.zip : existing.Zip,
    session.organizationId
  );
  const recipient = await prisma.recipients.update({
    where: { id },
    data: { ...mapPartyFields(body), isRemoteArea: remote.isRemote, remoteAreaCompanies: formatRemoteCompanies(remote.companies) as never },
  });
  return ok({ success: true, message: "Recipient updated successfully", recipient });
});

export const DELETE = createHandler({ parseIdParam: "id" }, async ({ req, session, id }) => {
  await requirePasswordConfirmed(req, session);
  if (!(await prisma.recipients.findFirst({ where: orgWhere(session, { id }) }))) return fail("Recipient not found", 404);
  await prisma.recipients.delete({ where: { id } });
  return ok({ success: true, message: "Recipient deleted successfully" });
});

export const PATCH = createHandler(
  { parseIdParam: "id", errorMessage: "Failed to update recipient" },
  async ({ req, session, id }) => {
    const body = (await req.json()) as Record<string, string | undefined>;
    const existing = await prisma.recipients.findFirst({ where: orgWhere(session, { id }) });
    if (!existing) return ok({ success: false, message: "Recipient not found" }, 404);

    const remote = await checkRemoteArea(
      prisma, body.Country || existing.Country || "",
      body.City !== undefined ? body.City : existing.City,
      body.Zip !== undefined ? body.Zip : existing.Zip,
      session.organizationId
    );
    const recipient = await prisma.recipients.update({
      where: { id },
      data: {
        Address: body.Address, City: body.City, State: body.State, Country: body.Country, Zip: body.Zip,
        isRemoteArea: remote.isRemote, remoteAreaCompanies: formatRemoteCompanies(remote.companies) as never,
      },
    });
    return ok({ success: true, recipient });
  }
);
