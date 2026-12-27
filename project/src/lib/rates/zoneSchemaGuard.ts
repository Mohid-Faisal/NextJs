import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

export const ZONE_SELECT_BASE = {
  id: true,
  organizationId: true,
  code: true,
  country: true,
  zone: true,
  service: true,
  phoneCode: true,
} satisfies Prisma.ZoneSelect;

export const ZONE_SELECT_WITH_ACTIVE = {
  ...ZONE_SELECT_BASE,
  isActive: true,
} satisfies Prisma.ZoneSelect;

export const ZONE_CHECK_SELECT_BASE = {
  id: true,
  code: true,
  country: true,
  zone: true,
  service: true,
} satisfies Prisma.ZoneSelect;

export const ZONE_CHECK_SELECT_WITH_ACTIVE = {
  ...ZONE_CHECK_SELECT_BASE,
  isActive: true,
} satisfies Prisma.ZoneSelect;

let confirmedPresent = false;
let lastFailedCheckAt = 0;
let inflight: Promise<boolean> | null = null;

const RETRY_INTERVAL_MS = 60_000;

/**
 * Ensures `Zone.isActive` exists in the live MySQL database when deployments
 * ship schema changes before `prisma migrate deploy` has been executed.
 * Caches `true` permanently once verified; caches failures briefly so apps
 * keep serving zone data safely and automatically pick up later migrations.
 */
export async function ensureZoneIsActiveColumn(): Promise<boolean> {
  if (confirmedPresent) return true;
  if (lastFailedCheckAt && Date.now() - lastFailedCheckAt < RETRY_INTERVAL_MS) {
    return false;
  }
  if (inflight) return inflight;

  inflight = (async () => {
    try {
      const rows = await prisma.$queryRawUnsafe<Array<{ cnt: bigint | number }>>(
        "SELECT COUNT(*) AS cnt FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'Zone' AND COLUMN_NAME = 'isActive'"
      );
      if (Number(rows?.[0]?.cnt ?? 0) > 0) {
        confirmedPresent = true;
        lastFailedCheckAt = 0;
        return true;
      }

      await prisma.$executeRawUnsafe(
        "ALTER TABLE `Zone` ADD COLUMN `isActive` BOOLEAN NOT NULL DEFAULT true"
      );
      confirmedPresent = true;
      lastFailedCheckAt = 0;
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/duplicate column|already exists|1060/i.test(msg)) {
        confirmedPresent = true;
        lastFailedCheckAt = 0;
        return true;
      }
      console.error("[zoneSchemaGuard] Unable to ensure Zone.isActive column:", msg);
      lastFailedCheckAt = Date.now();
      return false;
    } finally {
      inflight = null;
    }
  })();

  return inflight;
}

export function normalizeZoneActive<T extends { id: number }>(
  row: T
): Omit<T, "isActive"> & { isActive: boolean } {
  const maybe = row as T & { isActive?: boolean | null };
  return {
    ...maybe,
    isActive: maybe.isActive !== false,
  };
}
