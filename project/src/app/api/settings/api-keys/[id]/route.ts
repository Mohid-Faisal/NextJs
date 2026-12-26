import { prisma } from "@/lib/prisma";
import { audit } from "@/lib/audit";
import { createHandler, HttpError, ok } from "@/lib/api/handler";
import { ensureApiKeyTable } from "@/lib/api/apiKeys";

export const DELETE = createHandler(
  {
    roles: ["OWNER", "ADMIN"],
    parseIdParam: "id",
    errorMessage: "Failed to revoke API key",
  },
  async ({ req, session, id, searchParams }) => {
    await ensureApiKeyTable(prisma);

    const existing = await prisma.apiKey.findFirst({
      where: { id, organizationId: session.organizationId },
      select: { id: true, name: true, keyPrefix: true, revokedAt: true },
    });
    if (!existing) throw new HttpError(404, "API key not found");

    const permanent = searchParams.get("permanent") === "true" && existing.revokedAt != null;
    if (permanent) {
      await prisma.apiKey.delete({ where: { id: existing.id } });
    } else if (!existing.revokedAt) {
      await prisma.apiKey.update({
        where: { id: existing.id },
        data: { revokedAt: new Date() },
      });
    }

    await audit(session, req, "api_key.revoked", "ApiKey", existing.id, {
      name: existing.name,
      keyPrefix: existing.keyPrefix,
      permanent,
    });

    return ok({ success: true, permanent });
  }
);
