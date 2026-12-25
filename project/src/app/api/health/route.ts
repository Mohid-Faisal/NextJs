import { prisma } from "@/lib/prisma";
import { createHandler, ok } from "@/lib/api/handler";

export const dynamic = "force-dynamic";

export const GET = createHandler({ auth: "none" }, async () => {
  const startedAt = Date.now();
  let dbOk = false;
  try {
    await prisma.$queryRaw`SELECT 1`;
    dbOk = true;
  } catch {
    dbOk = false;
  }
  return ok(
    {
      status: dbOk ? "ok" : "degraded",
      checks: { database: dbOk ? "ok" : "fail" },
      latencyMs: Date.now() - startedAt,
      timestamp: new Date().toISOString(),
    },
    dbOk ? 200 : 503
  );
});
