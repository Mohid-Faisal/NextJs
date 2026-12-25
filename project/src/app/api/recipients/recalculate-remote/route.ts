import { prisma } from "@/lib/prisma";
import { createHandler, ok } from "@/lib/api/handler";
import { orgWhere } from "@/lib/core/tenant";
import { computeRemoteAreaStatus, formatRemoteCompanies } from "@/lib/rates/parser";

export const POST = createHandler({ errorMessage: "Failed to recalculate remote areas" }, async ({ session }) => {
  const [remoteAreas, recipients] = await Promise.all([
    prisma.remoteArea.findMany({ where: orgWhere(session), orderBy: { uploadedAt: "desc" } }),
    prisma.recipients.findMany({ where: orgWhere(session) }),
  ]);

  let updated = 0;
  let matchedRecipients = 0;

  for (const r of recipients) {
    const status = computeRemoteAreaStatus(remoteAreas, r.Country, r.City, r.Zip);
    const companiesJson = formatRemoteCompanies(status.companies);
    if (status.isRemote) matchedRecipients += 1;

    if (r.isRemoteArea !== status.isRemote || r.remoteAreaCompanies !== companiesJson) {
      await prisma.recipients.update({
        where: { id: r.id },
        data: { isRemoteArea: status.isRemote, remoteAreaCompanies: companiesJson as never },
      });
      updated += 1;
    }
  }

  return ok({
    success: true,
    totalRecipients: recipients.length,
    updated,
    remoteAreasCount: remoteAreas.length,
    matchedRecipients,
  });
});
