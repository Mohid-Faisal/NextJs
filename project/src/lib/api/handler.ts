import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import type { ZodType } from "zod";
import { prisma } from "@/lib/prisma";
import {
  checkPermissionForSession,
  getSession,
  isSuperAdmin,
  requireCronSecret,
  type SessionPayload,
} from "@/lib/core/auth";
import { getClientIp, rateLimit, rateLimitResponse } from "@/lib/rateLimit";
import { InvalidTransitionError } from "@/lib/stateMachines";
import {
  ensureMarketplaceReady,
  findActiveVendorForSession,
  parseOwnedRfqCookie,
  RFQ_COOKIE_NAME,
  VENDOR_COOKIE_NAME,
} from "@/lib/marketplace/store";

export type AuthMode = "none" | "session" | "superAdmin" | "cron" | "marketplace";

export class HttpError extends Error {
  status: number;
  details?: Record<string, unknown>;

  constructor(status: number, message: string, details?: Record<string, unknown>) {
    super(message);
    this.name = "HttpError";
    this.status = status;
    this.details = details;
  }
}

export function ok<T>(data: T, status = 200): NextResponse {
  return NextResponse.json(data as object, { status });
}

export function fail(
  message: string,
  status = 400,
  extra?: Record<string, unknown>
): NextResponse {
  return NextResponse.json(
    { success: false, error: message, ...(extra ?? {}) },
    { status }
  );
}

export function parseIntId(raw: string | undefined | null, label = "ID"): number {
  if (!raw || !/^\d+$/.test(raw.trim())) {
    throw new HttpError(400, `Invalid ${label}`);
  }
  const parsed = parseInt(raw.trim(), 10);
  if (!Number.isSafeInteger(parsed) || parsed <= 0) {
    throw new HttpError(400, `Invalid ${label}`);
  }
  return parsed;
}

export function mapPrismaError(err: unknown): NextResponse | null {
  if (typeof err !== "object" || err === null || !("code" in err)) return null;
  const code = (err as { code?: unknown }).code;
  const meta = (err as { meta?: { target?: string | string[] } }).meta;
  const target = Array.isArray(meta?.target)
    ? meta.target.join(", ")
    : typeof meta?.target === "string"
      ? meta.target
      : undefined;

  if (code === "P2002") {
    return fail(
      target ? `Duplicate value for ${target}` : "Record already exists",
      409,
      target ? { field: target } : undefined
    );
  }
  if (code === "P2025") {
    return fail("Record not found", 404);
  }
  if (code === "P2003") {
    return fail("Operation violates a related record reference", 400);
  }
  return null;
}

/** Standard password verification helper using bcryptjs for password-confirmed mutations. */
export async function verifyCallerPassword(
  userId: number,
  password: string
): Promise<boolean> {
  if (!password) return false;
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { password: true },
  });
  if (!user?.password) return false;
  return bcrypt.compare(password, user.password);
}

export interface RateLimitOption {
  requests: number;
  windowMs: number;
  key?: string;
}

export interface HandlerOptions<
  B = undefined,
  Q = undefined,
  A extends AuthMode = "session",
> {
  auth?: A;
  permission?: string;
  roles?: string[];
  /** Legacy alias for auth: "superAdmin" */
  superAdminOnly?: boolean;
  rateLimit?: RateLimitOption;
  /** Legacy alias for rateLimit */
  limit?: RateLimitOption;
  bodySchema?: ZodType<B>;
  querySchema?: ZodType<Q>;
  /** Dynamic param name (e.g. "id") automatically parsed as positive integer into ctx.id */
  parseIdParam?: string;
  /** Fallback 500 error message */
  errorMessage?: string;
}

type ResolvedSession<A extends AuthMode> = A extends "session" | "superAdmin"
  ? SessionPayload
  : SessionPayload | null;

type ResolvedOrgId<A extends AuthMode> = A extends "session" | "superAdmin"
  ? number
  : number | null;

export interface HandlerContext<
  B = undefined,
  Q = undefined,
  P = Record<string, string>,
  A extends AuthMode = "session",
> {
  req: NextRequest;
  session: ResolvedSession<A>;
  orgId: ResolvedOrgId<A>;
  body: B;
  query: Q;
  params: P;
  id: number;
  searchParams: URLSearchParams;
}

export type RouteFn<
  B = undefined,
  Q = undefined,
  P = Record<string, string>,
  A extends AuthMode = "session",
> = (ctx: HandlerContext<B, Q, P, A>) => Promise<Response> | Response;

type NextRouteHandler<P> = (
  req: NextRequest,
  routeCtx: { params: Promise<P> }
) => Promise<Response>;

function parseSearchParamsObject(searchParams: URLSearchParams): Record<string, string> {
  const obj: Record<string, string> = {};
  searchParams.forEach((value, key) => {
    obj[key] = value;
  });
  return obj;
}

/**
 * Central API route wrapper enforcing rate-limit -> auth/cron/RBAC/plan -> Zod body/query
 * -> dynamic param parsing -> handler -> HttpError / Prisma error / 500 mapping.
 */
export function createHandler<
  B = undefined,
  Q = undefined,
  P = Record<string, string>,
  A extends AuthMode = "session",
>(
  options: HandlerOptions<B, Q, A>,
  handler: RouteFn<B, Q, P, A>
): NextRouteHandler<P>;
export function createHandler<P = Record<string, string>>(
  handler: RouteFn<undefined, undefined, P, "session">
): NextRouteHandler<P>;
export function createHandler<
  B = undefined,
  Q = undefined,
  P = Record<string, string>,
  A extends AuthMode = "session",
>(
  optionsOrHandler: HandlerOptions<B, Q, A> | RouteFn<B, Q, P, A>,
  maybeHandler?: RouteFn<B, Q, P, A>
): NextRouteHandler<P> {
  const options: HandlerOptions<B, Q, A> =
    typeof optionsOrHandler === "function" ? {} : optionsOrHandler;
  const handler: RouteFn<B, Q, P, A> =
    typeof optionsOrHandler === "function" ? optionsOrHandler : maybeHandler!;

  const authMode: AuthMode = options.superAdminOnly
    ? "superAdmin"
    : (options.auth ?? "session");
  const rlCfg = options.rateLimit ?? options.limit;

  return async (
    req: NextRequest,
    routeCtx: { params: Promise<P> } = { params: Promise.resolve({} as P) }
  ): Promise<Response> => {
    try {
      const url = new URL(req.url);

      // 0. Rate limit
      if (rlCfg) {
        const key = rlCfg.key ?? url.pathname;
        const rl = rateLimit(
          `api:${key}:${getClientIp(req)}`,
          rlCfg.requests,
          rlCfg.windowMs
        );
        if (!rl.allowed) return rateLimitResponse(rl);
      }

      // 1. Auth & RBAC (single getSession() call — never duplicated)
      let session: SessionPayload | null = null;

      if (authMode === "cron") {
        const cronErr = requireCronSecret(req);
        if (cronErr) return cronErr;
      } else if (authMode === "session" || authMode === "superAdmin") {
        session = await getSession(req);
        if (!session) return fail("Unauthorized", 401);

        const platformAdmin = isSuperAdmin(session);
        if (authMode === "superAdmin" && !platformAdmin) {
          return fail("Forbidden", 403);
        }

        if (options.roles && options.roles.length > 0 && !platformAdmin) {
          if (!options.roles.includes(session.orgRole)) {
            return fail(
              `Forbidden: requires one of roles [${options.roles.join(", ")}]`,
              403
            );
          }
        }

        if (options.permission) {
          const denied = await checkPermissionForSession(session, options.permission);
          if (denied) return denied;
        }
      } else if (authMode === "marketplace") {
        const [, resolvedSession] = await Promise.all([
          ensureMarketplaceReady(),
          getSession(req),
        ]);
        session = resolvedSession;
      }

      // 2. Query validation
      let query = undefined as Q;
      if (options.querySchema) {
        const parsed = options.querySchema.safeParse(
          parseSearchParamsObject(url.searchParams)
        );
        if (!parsed.success) {
          return fail("Invalid query parameters", 400, {
            issues: parsed.error.issues.map((i) => ({
              path: i.path.join("."),
              message: i.message,
            })),
          });
        }
        query = parsed.data;
      }

      // 3. Body validation
      let body = undefined as B;
      if (options.bodySchema) {
        const raw = await req.json().catch(() => null);
        if (raw === null || typeof raw !== "object") {
          return fail("Invalid JSON body", 400);
        }
        const parsed = options.bodySchema.safeParse(raw);
        if (!parsed.success) {
          return fail("Validation failed", 400, {
            issues: parsed.error.issues.map((i) => ({
              path: i.path.join("."),
              message: i.message,
            })),
          });
        }
        body = parsed.data;
      }

      // 4. Route params & optional integer ID parsing
      const params = (await routeCtx?.params) ?? ({} as P);
      let id = 0;
      if (options.parseIdParam) {
        const rawId = (params as Record<string, string | undefined>)[options.parseIdParam];
        id = parseIntId(rawId, options.parseIdParam);
      }

      return await handler({
        req,
        session: session as ResolvedSession<A>,
        orgId: (session?.organizationId ?? null) as ResolvedOrgId<A>,
        body,
        query,
        params,
        id,
        searchParams: url.searchParams,
      });
    } catch (err) {
      if (err instanceof HttpError) {
        return fail(err.message, err.status, err.details);
      }
      if (err instanceof InvalidTransitionError) {
        return fail(err.message, err.statusCode, {
          machine: err.machine,
          from: err.from,
          to: err.to,
          allowed: err.allowed,
        });
      }
      const prismaRes = mapPrismaError(err);
      if (prismaRes) return prismaRes;

      console.error("[api/handler] unhandled error:", err);
      return fail(options.errorMessage ?? "Internal server error", 500);
    }
  };
}

// ─── Marketplace Auth Wrapper ────────────────────────────────────────────────

export type ActiveMarketplaceVendor = Awaited<
  ReturnType<typeof findActiveVendorForSession>
>;

export interface MarketplaceAuthOptions<B = undefined, Q = undefined> {
  skipBootstrap?: boolean;
  loadVendor?: boolean;
  requireSession?: boolean;
  requireSuperAdmin?: boolean;
  requireVendor?: boolean;
  rateLimit?: RateLimitOption;
  bodySchema?: ZodType<B>;
  querySchema?: ZodType<Q>;
  parseIdParam?: string;
  errorMessage?: string;
}

export interface MarketplaceContext<
  B = undefined,
  Q = undefined,
  P = Record<string, string>,
> extends HandlerContext<B, Q, P, "marketplace"> {
  ownedRfqTokens: Record<number, string>;
  vendorCookieId: number | null;
  activeVendor: ActiveMarketplaceVendor;
}

export function withMarketplaceAuth<
  B = undefined,
  Q = undefined,
  P = Record<string, string>,
>(
  options: MarketplaceAuthOptions<B, Q>,
  handler: (ctx: MarketplaceContext<B, Q, P>) => Promise<Response> | Response
): NextRouteHandler<P> {
  return createHandler<B, Q, P, "none">(
    {
      auth: "none",
      rateLimit: options.rateLimit,
      bodySchema: options.bodySchema,
      querySchema: options.querySchema,
      parseIdParam: options.parseIdParam,
      errorMessage: options.errorMessage,
    },
    async (ctx) => {
      const session = options.skipBootstrap
        ? await getSession(ctx.req)
        : (await Promise.all([ensureMarketplaceReady(), getSession(ctx.req)]))[1];

      if (options.requireSuperAdmin) {
        if (!session) return fail("Unauthorized", 401);
        if (!isSuperAdmin(session)) return fail("Forbidden", 403);
      } else if (options.requireSession && !session) {
        return fail("Unauthorized", 401);
      }

      const ownedRfqTokens = parseOwnedRfqCookie(
        ctx.req.cookies.get(RFQ_COOKIE_NAME)?.value
      );
      const rawVendorId = ctx.req.cookies.get(VENDOR_COOKIE_NAME)?.value;
      const vendorCookieId =
        rawVendorId && /^\d+$/.test(rawVendorId) ? parseInt(rawVendorId, 10) : null;

      const activeVendor =
        options.loadVendor === false
          ? null
          : await findActiveVendorForSession({
              sessionOrgId: session?.organizationId ?? null,
              sessionUserId: session?.userId ?? null,
              sessionEmail: session?.email ?? null,
              vendorCookieId,
            });

      if (options.requireVendor && !activeVendor) {
        return fail("Active verified provider profile required", 403);
      }

      return handler({
        ...ctx,
        session,
        orgId: session?.organizationId ?? null,
        ownedRfqTokens,
        vendorCookieId,
        activeVendor,
      });
    }
  );
}

// ─── Backwards-Compatible withAuth Export ────────────────────────────────────

export interface AuthContext<B, P> {
  req: NextRequest;
  session: SessionPayload;
  body: B;
  params: P;
}

interface WithAuthOptions<B> {
  permission?: string;
  roles?: string[];
  superAdminOnly?: boolean;
  limit?: RateLimitOption;
  bodySchema?: ZodType<B>;
}

type LegacyHandler<B, P> = (ctx: AuthContext<B, P>) => Promise<Response>;

export function withAuth<B = undefined, P = Record<string, string>>(
  handler: LegacyHandler<B, P>
): NextRouteHandler<P>;
export function withAuth<B = undefined, P = Record<string, string>>(
  options: WithAuthOptions<B>,
  handler: LegacyHandler<B, P>
): NextRouteHandler<P>;
export function withAuth<B = undefined, P = Record<string, string>>(
  optionsOrHandler: WithAuthOptions<B> | LegacyHandler<B, P>,
  maybeHandler?: LegacyHandler<B, P>
): NextRouteHandler<P> {
  const options: WithAuthOptions<B> =
    typeof optionsOrHandler === "function" ? {} : optionsOrHandler;
  const handler: LegacyHandler<B, P> =
    typeof optionsOrHandler === "function" ? optionsOrHandler : maybeHandler!;

  return createHandler<B, undefined, P, "session">(
    {
      auth: options.superAdminOnly ? "superAdmin" : "session",
      permission: options.permission,
      roles: options.roles,
      rateLimit: options.limit,
      bodySchema: options.bodySchema,
    } as HandlerOptions<B, undefined, "session">,
    ({ req, session, body, params }) => handler({ req, session, body, params })
  );
}
