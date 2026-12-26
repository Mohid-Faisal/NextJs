import { prisma } from "@/lib/prisma";
import { createHandler, ok } from "@/lib/api/handler";

const SETTING_KEY = "public_tools_disabled";
const REMOTE_AREA_KEY = "public_remote_area_enabled";

export const GET = createHandler({ auth: "none" }, async () => {
  try {
    const [globalRow, remoteAreaRow] = await Promise.all([
      prisma.appSetting.findUnique({ where: { key: SETTING_KEY } }),
      prisma.appSetting.findUnique({ where: { key: REMOTE_AREA_KEY } }),
    ]);
    const disabled = globalRow?.value == null ? true : globalRow.value !== "false";
    const remoteAreaEnabled =
      remoteAreaRow?.value == null ? !disabled : remoteAreaRow.value === "true";
    return ok({ disabled, remoteAreaEnabled });
  } catch (e) {
    console.error("public-tools GET error", e);
    return ok({ disabled: true, remoteAreaEnabled: false });
  }
});

export const POST = createHandler(
  { auth: "superAdmin", errorMessage: "Failed to persist public tools setting" },
  async ({ req }) => {
    const body = await req.json().catch(() => ({}));
    const hasDisabled = typeof body?.disabled === "boolean";
    const hasRemoteArea = typeof body?.remoteAreaEnabled === "boolean";

    if (hasDisabled) {
      const value = body.disabled ? "true" : "false";
      await prisma.appSetting.upsert({
        where: { key: SETTING_KEY },
        create: { key: SETTING_KEY, value },
        update: { value },
      });
    }
    if (hasRemoteArea) {
      const value = body.remoteAreaEnabled ? "true" : "false";
      await prisma.appSetting.upsert({
        where: { key: REMOTE_AREA_KEY },
        create: { key: REMOTE_AREA_KEY, value },
        update: { value },
      });
    }

    const [globalRow, remoteAreaRow] = await Promise.all([
      prisma.appSetting.findUnique({ where: { key: SETTING_KEY } }),
      prisma.appSetting.findUnique({ where: { key: REMOTE_AREA_KEY } }),
    ]);
    const disabled = globalRow?.value == null ? true : globalRow.value !== "false";
    const remoteAreaEnabled =
      remoteAreaRow?.value == null ? !disabled : remoteAreaRow.value === "true";
    return ok({ disabled, remoteAreaEnabled });
  }
);
