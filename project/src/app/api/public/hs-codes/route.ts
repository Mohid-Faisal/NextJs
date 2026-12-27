import { prisma } from "@/lib/prisma";
import { createHandler, ok } from "@/lib/api/handler";
import { matchHsCode } from "@/lib/matchHsCode";
import { getPublicToolsFlags, resolvePublicCatalogOrgId } from "@/lib/publicToolsConfig";

export const GET = createHandler(
  {
    auth: "none",
    rateLimit: { requests: 40, windowMs: 60_000 },
    errorMessage: "Failed to search HS codes",
  },
  async ({ searchParams }) => {
    const flags = await getPublicToolsFlags();
    if (flags.disabled || !flags.hsCodeEnabled) {
      return ok({ success: false, error: "HS Code Checker is currently disabled." }, 403);
    }

    const query = (searchParams.get("q") || "").trim();
    const category = (searchParams.get("category") || "").trim();

    const orgId = await resolvePublicCatalogOrgId("hsCode");
    if (!orgId) {
      return ok({
        success: true,
        query,
        category: category || "all",
        categories: [],
        results: [],
        bestMatch: null,
        total: 0,
      });
    }

    const [catRows, allActive] = await Promise.all([
      prisma.hsCode.findMany({
        where: { organizationId: orgId, active: true },
        select: { category: true },
        distinct: ["category"],
        orderBy: { category: "asc" },
      }),
      query
        ? prisma.hsCode.findMany({
            where: {
              organizationId: orgId,
              active: true,
              ...(category && category !== "all" ? { category } : {}),
            },
            select: { code: true, description: true, category: true },
            orderBy: { code: "asc" },
          })
        : prisma.hsCode.findMany({
            where: {
              organizationId: orgId,
              active: true,
              ...(category && category !== "all" ? { category } : {}),
            },
            select: { code: true, description: true, category: true },
            orderBy: { code: "asc" },
            take: 40,
          }),
    ]);

    const categories = catRows.map((c) => c.category).filter(Boolean);

    if (!query) {
      return ok({
        success: true,
        query: "",
        category: category || "all",
        categories,
        results: allActive,
        bestMatch: null,
        total: allActive.length,
      });
    }

    const qLower = query.toLowerCase();
    const tokens = qLower.split(/\s+/).filter((t) => t.length > 1);

    const scored = allActive
      .map((item) => {
        const codeLower = item.code.toLowerCase();
        const descLower = item.description.toLowerCase();
        const catLower = item.category.toLowerCase();
        let score = 0;
        if (codeLower === qLower) score += 100;
        else if (codeLower.startsWith(qLower)) score += 70;
        else if (codeLower.includes(qLower)) score += 45;

        if (descLower === qLower) score += 95;
        else if (descLower.includes(qLower)) score += 55;
        else if (qLower.includes(descLower) && descLower.length > 2) score += 40;

        if (catLower.includes(qLower)) score += 20;

        for (const t of tokens) {
          if (descLower.includes(t)) score += 12;
          if (codeLower.includes(t)) score += 10;
          if (catLower.includes(t)) score += 6;
        }
        return { item, score };
      })
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score || a.item.code.localeCompare(b.item.code));

    const results = scored.slice(0, 50).map((x) => x.item);
    const matchedCode = matchHsCode(query, allActive);
    const bestMatch =
      (matchedCode ? allActive.find((h) => h.code === matchedCode) : null) ??
      results[0] ??
      null;

    return ok({
      success: true,
      query,
      category: category || "all",
      categories,
      results,
      bestMatch,
      total: scored.length,
    });
  }
);
