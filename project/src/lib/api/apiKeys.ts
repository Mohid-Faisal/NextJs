import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { rateLimit } from "@/lib/rateLimit";
import { DEFAULT_ORG_ID, getOrgPlan } from "@/lib/billing/usage";
import { isSubscriptionInactive } from "@/lib/stateMachines";

export const API_KEY_PREFIX = "pss_live_";
export const DEFAULT_SCOPES = ["tracking:read"] as const;

export const V1_CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, X-API-Key, Content-Type",
  "Access-Control-Expose-Headers": "X-RateLimit-Limit, X-RateLimit-Remaining, Retry-After",
};

let apiKeyTableReady: Promise<void> | null = null;

/** Idempotently creates the ApiKey table if a deployment has not run the SQL migration yet. */
export async function ensureApiKeyTable(db: any = prisma): Promise<void> {
  if (typeof db?.$executeRawUnsafe !== "function") return;
  if (db !== prisma) {
    await db.$executeRawUnsafe(API_KEY_TABLE_DDL);
    return;
  }
  if (!apiKeyTableReady) {
    apiKeyTableReady = db.$executeRawUnsafe(API_KEY_TABLE_DDL).then(
      () => undefined,
      (err: unknown) => {
        apiKeyTableReady = null;
        throw err;
      }
    );
  }
  await apiKeyTableReady;
}

const API_KEY_TABLE_DDL = `
CREATE TABLE IF NOT EXISTS \`ApiKey\` (
  \`id\` INTEGER NOT NULL AUTO_INCREMENT,
  \`organizationId\` INTEGER NOT NULL,
  \`name\` VARCHAR(191) NOT NULL,
  \`keyPrefix\` VARCHAR(191) NOT NULL,
  \`keyHash\` VARCHAR(191) NOT NULL,
  \`scopes\` JSON NOT NULL,
  \`rateLimitPerMin\` INTEGER NOT NULL DEFAULT 60,
  \`requestCount\` INTEGER NOT NULL DEFAULT 0,
  \`lastUsedAt\` DATETIME(3) NULL,
  \`expiresAt\` DATETIME(3) NULL,
  \`revokedAt\` DATETIME(3) NULL,
  \`createdByUserId\` INTEGER NULL,
  \`createdAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE INDEX \`ApiKey_keyHash_key\`(\`keyHash\`),
  INDEX \`ApiKey_organizationId_idx\`(\`organizationId\`),
  INDEX \`ApiKey_organizationId_revokedAt_idx\`(\`organizationId\`, \`revokedAt\`),
  PRIMARY KEY (\`id\`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
`;

export function hashApiKey(rawKey: string): string {
  return crypto.createHash("sha256").update(rawKey).digest("hex");
}

export function generateApiKey(): { rawKey: string; keyPrefix: string; keyHash: string } {
  const random = crypto.randomBytes(24).toString("base64url");
  const rawKey = `${API_KEY_PREFIX}${random}`;
  return {
    rawKey,
    keyPrefix: rawKey.slice(0, 16),
    keyHash: hashApiKey(rawKey),
  };
}

export function extractApiKeyFromRequest(req: Request): string | null {
  const authHeader = req.headers.get("authorization") ?? req.headers.get("Authorization");
  if (authHeader) {
    const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
    if (match?.[1]?.trim()) return match[1].trim();
  }
  const apiKeyHeader = req.headers.get("x-api-key") ?? req.headers.get("X-API-Key");
  if (apiKeyHeader?.trim()) return apiKeyHeader.trim();
  return null;
}

export function v1Options(): NextResponse {
  return new NextResponse(null, { status: 204, headers: V1_CORS_HEADERS });
}

export function v1Json(
  body: unknown,
  status = 200,
  extraHeaders?: Record<string, string>
): NextResponse {
  return NextResponse.json(body, {
    status,
    headers: { ...V1_CORS_HEADERS, ...(extraHeaders ?? {}) },
  });
}

export function v1Error(
  status: number,
  code: string,
  message: string,
  extraHeaders?: Record<string, string>
): NextResponse {
  return v1Json({ success: false, error: { code, message } }, status, extraHeaders);
}

function parseScopes(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.filter((s): s is string => typeof s === "string" && s.trim().length > 0);
  }
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed)
        ? parsed.filter((s): s is string => typeof s === "string" && s.trim().length > 0)
        : [];
    } catch {
      return [];
    }
  }
  return [];
}

export type AuthenticatedApiKey =
  | {
      ok: true;
      apiKey: { id: number; organizationId: number; name: string; keyPrefix: string; rateLimitPerMin: number; scopes: unknown };
      organization: { id: number; name: string; slug: string; status: string; logoUrl: string | null };
      rateHeaders: Record<string, string>;
    }
  | { ok: false; response: NextResponse };

export async function authenticateApiKey(
  req: Request,
  opts?: {
    requiredScope?: string;
    db?: any;
    checkPlan?: typeof getOrgPlan;
    limiter?: typeof rateLimit;
  }
): Promise<AuthenticatedApiKey> {
  const db = opts?.db ?? prisma;
  const checkPlan = opts?.checkPlan ?? getOrgPlan;
  const limiter = opts?.limiter ?? rateLimit;

  if (db === prisma) {
    await ensureApiKeyTable(db);
  }

  const rawKey = extractApiKeyFromRequest(req);
  if (!rawKey) {
    return {
      ok: false,
      response: v1Error(
        401,
        "MISSING_API_KEY",
        "Provide an API key via 'Authorization: Bearer <key>' or 'X-API-Key' header."
      ),
    };
  }

  if (!rawKey.startsWith(API_KEY_PREFIX)) {
    return {
      ok: false,
      response: v1Error(401, "INVALID_API_KEY", "API key format is invalid."),
    };
  }

  const record = await db.apiKey.findUnique({
    where: { keyHash: hashApiKey(rawKey) },
    include: {
      organization: {
        select: { id: true, name: true, slug: true, status: true, logoUrl: true },
      },
    },
  });

  if (!record) {
    return {
      ok: false,
      response: v1Error(401, "INVALID_API_KEY", "API key was not recognized."),
    };
  }

  if (record.revokedAt) {
    return {
      ok: false,
      response: v1Error(401, "API_KEY_REVOKED", "This API key has been revoked."),
    };
  }

  if (record.expiresAt && new Date(record.expiresAt).getTime() < Date.now()) {
    return {
      ok: false,
      response: v1Error(401, "API_KEY_EXPIRED", "This API key has expired."),
    };
  }

  if (!record.organization || record.organization.status === "suspended") {
    return {
      ok: false,
      response: v1Error(
        403,
        "ORGANIZATION_SUSPENDED",
        "This organization's access is suspended. Please contact support."
      ),
    };
  }

  if (record.organizationId !== DEFAULT_ORG_ID) {
    const plan = await checkPlan(record.organizationId);
    if (plan) {
      if (isSubscriptionInactive(plan.subscriptionStatus)) {
        return {
          ok: false,
          response: v1Error(
            403,
            "SUBSCRIPTION_INACTIVE",
            "This organization's subscription is inactive."
          ),
        };
      }
      if (
        plan.subscriptionStatus === "trialing" &&
        plan.trialEndsAt &&
        plan.trialEndsAt.getTime() < Date.now()
      ) {
        return {
          ok: false,
          response: v1Error(
            403,
            "TRIAL_EXPIRED",
            "This organization's free trial has expired."
          ),
        };
      }
    }
  }

  if (opts?.requiredScope) {
    const scopes = parseScopes(record.scopes);
    if (!scopes.includes(opts.requiredScope) && !scopes.includes("*")) {
      return {
        ok: false,
        response: v1Error(
          403,
          "INSUFFICIENT_SCOPE",
          `API key is missing required scope '${opts.requiredScope}'.`
        ),
      };
    }
  }

  const limit = Math.max(10, Number(record.rateLimitPerMin) || 60);
  const rl = limiter(`v1:key:${record.id}`, limit, 60_000);
  if (!rl.allowed) {
    return {
      ok: false,
      response: v1Error(
        429,
        "RATE_LIMIT_EXCEEDED",
        `Rate limit exceeded (${limit} requests per minute). Please retry shortly.`,
        {
          "Retry-After": String(rl.retryAfterSeconds),
          "X-RateLimit-Limit": String(limit),
          "X-RateLimit-Remaining": "0",
        }
      ),
    };
  }

  // Fire-and-forget usage tracking; never block or fail the tracking lookup.
  Promise.resolve(
    db.apiKey.update({
      where: { id: record.id },
      data: { requestCount: { increment: 1 }, lastUsedAt: new Date() },
    })
  ).catch(() => undefined);

  return {
    ok: true,
    apiKey: record,
    organization: record.organization,
    rateHeaders: {
      "X-RateLimit-Limit": String(limit),
      "X-RateLimit-Remaining": String(rl.remaining),
    },
  };
}
