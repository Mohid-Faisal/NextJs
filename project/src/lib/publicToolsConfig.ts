import { prisma } from "@/lib/prisma";

export const PUBLIC_TOOLS_DISABLED_KEY = "public_tools_disabled";
export const PUBLIC_REMOTE_AREA_KEY = "public_remote_area_enabled";
export const PUBLIC_HS_CODE_KEY = "public_hs_code_enabled";

export interface PublicToolsFlags {
  disabled: boolean;
  remoteAreaEnabled: boolean;
  hsCodeEnabled: boolean;
}

export async function getPublicToolsFlags(): Promise<PublicToolsFlags> {
  try {
    const [globalRow, remoteAreaRow, hsCodeRow] = await Promise.all([
      prisma.appSetting.findUnique({ where: { key: PUBLIC_TOOLS_DISABLED_KEY } }),
      prisma.appSetting.findUnique({ where: { key: PUBLIC_REMOTE_AREA_KEY } }),
      prisma.appSetting.findUnique({ where: { key: PUBLIC_HS_CODE_KEY } }),
    ]);

    const disabled = globalRow?.value == null ? true : globalRow.value !== "false";
    const remoteAreaEnabled =
      remoteAreaRow?.value == null ? !disabled : remoteAreaRow.value === "true";
    const hsCodeEnabled =
      hsCodeRow?.value == null ? !disabled : hsCodeRow.value === "true";

    return { disabled, remoteAreaEnabled, hsCodeEnabled };
  } catch (e) {
    console.error("getPublicToolsFlags error", e);
    return { disabled: true, remoteAreaEnabled: false, hsCodeEnabled: false };
  }
}

export async function resolvePublicCatalogOrgId(
  kind: "remoteArea" | "hsCode"
): Promise<number | null> {
  const envRaw = process.env.PUBLIC_CATALOG_ORG_ID;
  if (envRaw && /^\d+$/.test(envRaw.trim())) {
    const parsed = parseInt(envRaw.trim(), 10);
    if (parsed > 0) return parsed;
  }

  if (kind === "remoteArea") {
    const groups = await prisma.remoteArea.groupBy({
      by: ["organizationId"],
      _count: { _all: true },
    });
    if (groups.length === 0) return null;
    groups.sort((a, b) => b._count._all - a._count._all || a.organizationId - b.organizationId);
    return groups[0].organizationId;
  }

  const groups = await prisma.hsCode.groupBy({
    by: ["organizationId"],
    where: { active: true },
    _count: { _all: true },
  });
  if (groups.length === 0) return null;
  groups.sort((a, b) => b._count._all - a._count._all || a.organizationId - b.organizationId);
  return groups[0].organizationId;
}
