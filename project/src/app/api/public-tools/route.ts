import { prisma } from "@/lib/prisma";
import { createHandler, ok } from "@/lib/api/handler";

const SETTING_KEY = "public_tools_disabled";

export const GET = createHandler({ auth: "none" }, async () => {
  try {
    const row = await prisma.appSetting.findUnique({ where: { key: SETTING_KEY } });
    return ok({ disabled: row?.value == null ? true : row.value !== "false" });
  } catch (e) {
    console.error("public-tools GET error", e);
    return ok({ disabled: true });
  }
});

export const POST = createHandler(
  { auth: "superAdmin", errorMessage: "Failed to persist public tools setting" },
  async ({ req }) => {
    const body = await req.json().catch(() => ({}));
    const disabled = Boolean(body?.disabled);
    const value = disabled ? "true" : "false";
    await prisma.appSetting.upsert({ where: { key: SETTING_KEY }, create: { key: SETTING_KEY, value }, update: { value } });
    return ok({ disabled });
  }
);
