import { prisma } from "@/lib/prisma";
import { createHandler, HttpError, ok } from "@/lib/api/handler";
import { findOrgChartAccountByCode, orgData, orgWhere } from "@/lib/core/tenant";
import { parseListPaging } from "@/lib/core/format";
import { defaultAccounts } from "@/lib/accounts/defaultAccounts";

export const GET = createHandler(
  { permission: "view_revenue", errorMessage: "Failed to fetch chart of accounts" },
  async ({ session, searchParams }) => {
    const { page, take: limit, skip } = parseListPaging(searchParams, 50);
    const search = searchParams.get("search") || "";
    const category = searchParams.get("category") || "";
    const type = searchParams.get("type") || "";
    const isActive = searchParams.get("isActive");

    const where: any = {
      ...orgWhere(session),
      ...(search ? { OR: [{ code: { contains: search } }, { accountName: { contains: search } }, { description: { contains: search } }] } : {}),
      ...(category ? { category } : {}),
      ...(type ? { type } : {}),
      ...(isActive !== null ? { isActive: isActive === "true" } : {}),
    };

    const [accounts, total] = await Promise.all([
      prisma.chartOfAccount.findMany({ where, orderBy: [{ category: "asc" }, { code: "asc" }], skip, take: limit }),
      prisma.chartOfAccount.count({ where }),
    ]);

    return ok({ success: true, data: accounts, total, page, totalPages: Math.ceil(total / limit) });
  }
);

export const POST = createHandler(
  { permission: "manage_billing", errorMessage: "Failed to create account" },
  async ({ req, session }) => {
    const { code, accountName, category, type, debitRule, creditRule, description } = await req.json();
    if (!code || !accountName || !category || !type) {
      throw new HttpError(400, "Code, account name, category, and type are required");
    }
    if (await findOrgChartAccountByCode(session, code)) {
      throw new HttpError(400, "Account code already exists");
    }

    const account = await prisma.chartOfAccount.create({
      data: orgData(session, {
        code,
        accountName,
        category,
        type,
        debitRule: debitRule || "",
        creditRule: creditRule || "",
        description,
        isActive: true,
      }),
    });

    return ok({ success: true, data: account, message: "Account created successfully" });
  }
);

export const PUT = createHandler(
  { permission: "manage_billing", errorMessage: "Failed to initialize accounts" },
  async ({ req, session }) => {
    const { action } = await req.json();
    if (action !== "initialize") throw new HttpError(400, "Invalid action");

    if ((await prisma.chartOfAccount.count({ where: orgWhere(session) })) > 0) {
      throw new HttpError(400, "Chart of accounts already initialized");
    }

    const created = await prisma.chartOfAccount.createMany({
      data: defaultAccounts.map((account) => orgData(session, account)),
    });

    return ok({
      success: true,
      message: `Successfully initialized ${created.count} default accounts`,
      count: created.count,
    });
  }
);
