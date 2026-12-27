import { prisma } from "@/lib/prisma";
import { createHandler, ok } from "@/lib/api/handler";
import {
  getPublicToolsFlags,
  PUBLIC_HS_CODE_KEY,
  PUBLIC_REMOTE_AREA_KEY,
  PUBLIC_TOOLS_DISABLED_KEY,
} from "@/lib/publicToolsConfig";

export const GET = createHandler({ auth: "none" }, async () => {
  const flags = await getPublicToolsFlags();
  return ok(flags);
});

export const POST = createHandler(
  { auth: "superAdmin", errorMessage: "Failed to persist public tools setting" },
  async ({ req }) => {
    const body = await req.json().catch(() => ({}));
    const hasDisabled = typeof body?.disabled === "boolean";
    const hasRemoteArea = typeof body?.remoteAreaEnabled === "boolean";
    const hasHsCode = typeof body?.hsCodeEnabled === "boolean";

    if (hasDisabled) {
      const value = body.disabled ? "true" : "false";
      await prisma.appSetting.upsert({
        where: { key: PUBLIC_TOOLS_DISABLED_KEY },
        create: { key: PUBLIC_TOOLS_DISABLED_KEY, value },
        update: { value },
      });
    }
    if (hasRemoteArea) {
      const value = body.remoteAreaEnabled ? "true" : "false";
      await prisma.appSetting.upsert({
        where: { key: PUBLIC_REMOTE_AREA_KEY },
        create: { key: PUBLIC_REMOTE_AREA_KEY, value },
        update: { value },
      });
    }
    if (hasHsCode) {
      const value = body.hsCodeEnabled ? "true" : "false";
      await prisma.appSetting.upsert({
        where: { key: PUBLIC_HS_CODE_KEY },
        create: { key: PUBLIC_HS_CODE_KEY, value },
        update: { value },
      });
    }

    const flags = await getPublicToolsFlags();
    return ok(flags);
  }
);
