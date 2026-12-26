import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { audit } from "@/lib/audit";
import { createHandler, HttpError, ok } from "@/lib/api/handler";
import { DEFAULT_SCOPES, ensureApiKeyTable, generateApiKey } from "@/lib/api/apiKeys";

const MAX_ACTIVE_KEYS_PER_ORG = 10;

const createApiKeySchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(80),
  rateLimitPerMin: z.coerce.number().int().min(10).max(600).optional().default(60),
  expiresInDays: z.coerce.number().int().min(1).max(3650).nullable().optional(),
});

const PUBLIC_API_KEY_SELECT = {
  id: true,
  name: true,
  keyPrefix: true,
  scopes: true,
  rateLimitPerMin: true,
  requestCount: true,
  lastUsedAt: true,
  expiresAt: true,
  revokedAt: true,
  createdAt: true,
} as const;

export const GET = createHandler(
  { roles: ["OWNER", "ADMIN"], errorMessage: "Failed to load API keys" },
  async ({ session }) => {
    await ensureApiKeyTable(prisma);

    const [org, apiKeys] = await Promise.all([
      prisma.organization.findUnique({
        where: { id: session.organizationId },
        select: { id: true, name: true, slug: true },
      }),
      prisma.apiKey.findMany({
        where: { organizationId: session.organizationId },
        orderBy: { createdAt: "desc" },
        select: PUBLIC_API_KEY_SELECT,
      }),
    ]);

    return ok({
      success: true,
      organization: org,
      apiKeys,
      totalRequests: apiKeys.reduce((sum, k) => sum + (Number(k.requestCount) || 0), 0),
    });
  }
);

export const POST = createHandler(
  {
    roles: ["OWNER", "ADMIN"],
    bodySchema: createApiKeySchema,
    errorMessage: "Failed to create API key",
  },
  async ({ req, session, body }) => {
    await ensureApiKeyTable(prisma);

    const org = await prisma.organization.findUnique({
      where: { id: session.organizationId },
      select: { id: true, slug: true },
    });
    if (org?.slug === "pss-demo") {
      throw new HttpError(403, "API key creation is disabled in the demo workspace.");
    }

    const activeCount = await prisma.apiKey.count({
      where: { organizationId: session.organizationId, revokedAt: null },
    });
    if (activeCount >= MAX_ACTIVE_KEYS_PER_ORG) {
      throw new HttpError(
        400,
        `Maximum of ${MAX_ACTIVE_KEYS_PER_ORG} active API keys allowed. Revoke an unused key first.`
      );
    }

    const { rawKey, keyPrefix, keyHash } = generateApiKey();
    const expiresAt = body.expiresInDays
      ? new Date(Date.now() + body.expiresInDays * 24 * 60 * 60 * 1000)
      : null;

    const created = await prisma.apiKey.create({
      data: {
        organizationId: session.organizationId,
        name: body.name,
        keyPrefix,
        keyHash,
        scopes: [...DEFAULT_SCOPES],
        rateLimitPerMin: body.rateLimitPerMin,
        expiresAt,
        createdByUserId: session.userId,
      },
      select: PUBLIC_API_KEY_SELECT,
    });

    await audit(session, req, "api_key.created", "ApiKey", created.id, {
      name: created.name,
      keyPrefix: created.keyPrefix,
      rateLimitPerMin: created.rateLimitPerMin,
    });

    return ok({ success: true, apiKey: created, secretKey: rawKey }, 201);
  }
);
