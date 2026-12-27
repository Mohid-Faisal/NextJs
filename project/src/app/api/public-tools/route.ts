import { prisma } from "@/lib/prisma";
import { createHandler, ok } from "@/lib/api/handler";
import {
  getPublicToolsFlags,
  PUBLIC_HS_CODE_KEY,
  PUBLIC_REMOTE_AREA_KEY,
  PUBLIC_VOLUMETRIC_KEY,
} from "@/lib/publicToolsConfig";

export const GET = createHandler({ auth: "none" }, async () => {
  const flags = await getPublicToolsFlags();
  return ok(flags);
});

export const POST = createHandler(
  { auth: "superAdmin", errorMessage: "Failed to persist public tools setting" },
  async ({ req }) => {
    const body = await req.json().catch(() => ({}));
    const hasRemoteArea = typeof body?.remoteAreaEnabled === "boolean";
    const hasHsCode = typeof body?.hsCodeEnabled === "boolean";
    const hasVolumetric = typeof body?.volumetricEnabled === "boolean";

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
    if (hasVolumetric) {
      const value = body.volumetricEnabled ? "true" : "false";
      await prisma.appSetting.upsert({
        where: { key: PUBLIC_VOLUMETRIC_KEY },
        create: { key: PUBLIC_VOLUMETRIC_KEY, value },
        update: { value },
      });
    }

    const flags = await getPublicToolsFlags();
    return ok(flags);
  }
);
