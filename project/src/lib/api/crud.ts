import type { NextRequest } from "next/server";
import type { ZodType } from "zod";
import {
  createHandler,
  fail,
  HttpError,
  ok,
  verifyCallerPassword,
} from "@/lib/api/handler";
import type { SessionPayload } from "@/lib/core/auth";
import { parseListPaging } from "@/lib/core/format";
import { orgData, orgWhere } from "@/lib/core/tenant";

export interface PrismaCrudDelegate {
  findMany: (args?: any) => Promise<any[]>;
  findFirst: (args?: any) => Promise<any | null>;
  count: (args?: any) => Promise<number>;
  create: (args: any) => Promise<any>;
  update: (args: any) => Promise<any>;
  delete: (args: any) => Promise<any>;
}

export interface OrgCrudConfig<TCreate = Record<string, unknown>, TUpdate = Record<string, unknown>> {
  delegate: () => PrismaCrudDelegate;
  entityName: string;
  /** JSON key for list responses (e.g. "agencies", "customers", "data"). */
  listKey?: string;
  /** JSON key for single-item responses (e.g. "agency", "customer", "data"). */
  itemKey?: string;
  /** Optional RBAC permissions per action. */
  permissions?: {
    read?: string;
    create?: string;
    update?: string;
    delete?: string;
  };
  roles?: string[];
  searchFields?: string[];
  defaultSort?: { field: string; order: "asc" | "desc" };
  allowedSortFields?: string[];
  defaultLimit?: number;
  include?: Record<string, unknown>;
  select?: Record<string, unknown>;
  createSchema?: ZodType<TCreate>;
  updateSchema?: ZodType<TUpdate>;
  /** Require `{ password }` verified against caller's account before DELETE. */
  requirePasswordOnDelete?: boolean;
  buildWhere?: (
    searchParams: URLSearchParams,
    session: SessionPayload
  ) => Record<string, unknown>;
  beforeCreate?: (
    data: TCreate,
    session: SessionPayload
  ) => Promise<Record<string, unknown>> | Record<string, unknown>;
  beforeUpdate?: (
    id: number,
    data: TUpdate,
    existing: any,
    session: SessionPayload
  ) => Promise<Record<string, unknown>> | Record<string, unknown>;
  beforeDelete?: (id: number, existing: any, session: SessionPayload) => Promise<void> | void;
  transformItem?: (item: any) => any;
}

/**
 * Factory producing org-scoped REST CRUD handlers (`list`, `create`, `getOne`, `update`, `remove`)
 * that guarantee multi-tenant organizationId isolation, pagination, sorting, and error mapping.
 */
export function createOrgCrudRoutes<
  TCreate = Record<string, unknown>,
  TUpdate = Record<string, unknown>,
>(config: OrgCrudConfig<TCreate, TUpdate>) {
  const listKey = config.listKey ?? "data";
  const itemKey = config.itemKey ?? "data";
  const defaultSort = config.defaultSort ?? { field: "id", order: "desc" as const };
  const transform = config.transformItem ?? ((x: any) => x);

  const list = createHandler(
    { permission: config.permissions?.read, roles: config.roles },
    async ({ session, searchParams }) => {
      const { page, take, skip } = parseListPaging(searchParams, config.defaultLimit ?? 50);
      const search = (searchParams.get("search") || searchParams.get("q") || "").trim();
      const extraWhere = config.buildWhere ? config.buildWhere(searchParams, session) : {};

      const where: Record<string, unknown> = orgWhere(session, extraWhere);
      if (search && config.searchFields && config.searchFields.length > 0) {
        where.OR = config.searchFields.map((field) => ({
          [field]: { contains: search },
        }));
      }

      const rawSort = searchParams.get("sortField") || defaultSort.field;
      const sortField =
        config.allowedSortFields && !config.allowedSortFields.includes(rawSort)
          ? defaultSort.field
          : rawSort;
      const sortOrder =
        (searchParams.get("sortOrder") || defaultSort.order).toLowerCase() === "asc"
          ? "asc"
          : "desc";

      const model = config.delegate();
      const [rows, total] = await Promise.all([
        model.findMany({
          where,
          orderBy: { [sortField]: sortOrder },
          skip,
          take,
          ...(config.include ? { include: config.include } : {}),
          ...(config.select ? { select: config.select } : {}),
        }),
        model.count({ where }),
      ]);

      return ok({
        success: true,
        [listKey]: rows.map(transform),
        total,
        page,
        limit: take,
        totalPages: Math.max(1, Math.ceil(total / take)),
      });
    }
  );

  const create = createHandler(
    {
      permission: config.permissions?.create,
      roles: config.roles,
      bodySchema: config.createSchema,
    },
    async ({ req, session, body }) => {
      const rawBody = (
        config.createSchema ? body : await req.json().catch(() => null)
      ) as TCreate | null;
      if (!rawBody || typeof rawBody !== "object") {
        throw new HttpError(400, "Invalid JSON body");
      }

      const prepared = config.beforeCreate
        ? await config.beforeCreate(rawBody, session)
        : (rawBody as Record<string, unknown>);
      const created = await config.delegate().create({
        data: orgData(session, prepared),
        ...(config.include ? { include: config.include } : {}),
        ...(config.select ? { select: config.select } : {}),
      });

      return ok({ success: true, [itemKey]: transform(created) }, 201);
    }
  );

  const getOne = createHandler(
    {
      permission: config.permissions?.read,
      roles: config.roles,
      parseIdParam: "id",
    },
    async ({ session, id }) => {
      const item = await config.delegate().findFirst({
        where: orgWhere(session, { id }),
        ...(config.include ? { include: config.include } : {}),
        ...(config.select ? { select: config.select } : {}),
      });
      if (!item) return fail(`${config.entityName} not found`, 404);
      return ok({ success: true, [itemKey]: transform(item) });
    }
  );

  const update = createHandler(
    {
      permission: config.permissions?.update,
      roles: config.roles,
      bodySchema: config.updateSchema,
      parseIdParam: "id",
    },
    async ({ req, session, id, body }) => {
      const model = config.delegate();
      const existing = await model.findFirst({ where: orgWhere(session, { id }) });
      if (!existing) return fail(`${config.entityName} not found`, 404);

      const rawBody = (
        config.updateSchema ? body : await req.json().catch(() => null)
      ) as TUpdate | null;
      if (!rawBody || typeof rawBody !== "object") {
        throw new HttpError(400, "Invalid JSON body");
      }

      const prepared = config.beforeUpdate
        ? await config.beforeUpdate(id, rawBody, existing, session)
        : (rawBody as Record<string, unknown>);
      const { organizationId: _ignoredOrgId, ...safeData } = prepared;
      void _ignoredOrgId;

      const updated = await model.update({
        where: { id: existing.id },
        data: safeData,
        ...(config.include ? { include: config.include } : {}),
        ...(config.select ? { select: config.select } : {}),
      });

      return ok({ success: true, [itemKey]: transform(updated) });
    }
  );

  const remove = createHandler(
    {
      permission: config.permissions?.delete,
      roles: config.roles,
      parseIdParam: "id",
    },
    async ({ req, session, id }) => {
      const model = config.delegate();
      const existing = await model.findFirst({ where: orgWhere(session, { id }) });
      if (!existing) return fail(`${config.entityName} not found`, 404);

      if (config.requirePasswordOnDelete) {
        const body = (await (req as NextRequest).json().catch(() => ({}))) as {
          password?: string;
        };
        const valid = await verifyCallerPassword(session.userId, body.password || "");
        if (!valid) return fail("Invalid password", 401);
      }

      if (config.beforeDelete) {
        await config.beforeDelete(id, existing, session);
      }

      await model.delete({ where: { id: existing.id } });
      return ok({ success: true, message: `${config.entityName} deleted` });
    }
  );

  return { list, create, getOne, update, remove };
}

export interface OrgSearchConfig {
  delegate: () => Pick<PrismaCrudDelegate, "findMany">;
  searchFields: string[];
  select?: Record<string, unknown>;
  permission?: string;
  limit?: number;
  orderBy?: Record<string, "asc" | "desc">;
  /** JSON wrapper key; omit to return the array directly. */
  resultKey?: string;
  extraWhere?: (
    searchParams: URLSearchParams,
    session: SessionPayload
  ) => Record<string, unknown>;
  transform?: (row: any) => any;
}

/** Factory for org-scoped autocomplete `/api/search/*` routes. */
export function createOrgSearchRoute(config: OrgSearchConfig) {
  return createHandler({ permission: config.permission }, async ({ session, searchParams }) => {
    const q = (searchParams.get("q") || searchParams.get("query") || searchParams.get("search") || "").trim();
    const rawLimit = parseInt(searchParams.get("limit") || String(config.limit ?? 20), 10);
    const take = Math.min(100, Math.max(1, Number.isFinite(rawLimit) ? rawLimit : 20));
    const extra = config.extraWhere ? config.extraWhere(searchParams, session) : {};

    const where: Record<string, unknown> = orgWhere(session, extra);
    if (q) {
      where.OR = config.searchFields.map((field) => ({
        [field]: { contains: q },
      }));
    }

    const rows = await config.delegate().findMany({
      where,
      ...(config.select ? { select: config.select } : {}),
      ...(config.orderBy ? { orderBy: config.orderBy } : {}),
      take,
    });

    const mapped = config.transform ? rows.map(config.transform) : rows;
    return config.resultKey ? ok({ success: true, [config.resultKey]: mapped }) : ok(mapped);
  });
}
