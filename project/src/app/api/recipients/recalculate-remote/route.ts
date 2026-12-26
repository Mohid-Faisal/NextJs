import { prisma } from "@/lib/prisma";
import { createHandler, ok } from "@/lib/api/handler";
import { orgWhere } from "@/lib/core/tenant";
import { computeRemoteAreaStatus, formatRemoteCompanies } from "@/lib/rates/parser";

export const POST = createHandler({ errorMessage: "Failed to recalculate remote areas" }, async ({ session }) => {
  const [remoteAreas, recipients] = await Promise.all([
    prisma.remoteArea.findMany({ where: orgWhere(session), orderBy: { uploadedAt: "desc" } }),
    prisma.recipients.findMany({ where: orgWhere(session) }),
  ]);

  let matchedRecipients = 0;
  const pendingUpdates: Array<{ id: number; isRemoteArea: boolean; remoteAreaCompanies: unknown }> = [];

  for (const r of recipients) {
    const status = computeRemoteAreaStatus(remoteAreas, r.Country, r.City, r.Zip);
    const companiesJson = formatRemoteCompanies(status.companies);
    if (status.isRemote) matchedRecipients += 1;

    if (r.isRemoteArea !== status.isRemote || r.remoteAreaCompanies !== companiesJson) {
      pendingUpdates.push({
        id: r.id,
        isRemoteArea: status.isRemote,
        remoteAreaCompanies: companiesJson as never,
      });
    }
  }

  const CHUNK_SIZE = 25;
  for (let i = 0; i < pendingUpdates.length; i += CHUNK_SIZE) {
    const chunk = pendingUpdates.slice(i, i + CHUNK_SIZE);
    await Promise.all(
      chunk.map((u) =>
        prisma.recipients.update({
          where: { id: u.id },
          data: { isRemoteArea: u.isRemoteArea, remoteAreaCompanies: u.remoteAreaCompanies as never },
        })
      )
    );
  }
  const updated = pendingUpdates.length;

  return ok({
    success: true,
    totalRecipients: recipients.length,
    updated,
    remoteAreasCount: remoteAreas.length,
    matchedRecipients,
  });
});
