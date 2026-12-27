import { prisma } from "@/lib/prisma";
import { createHandler, ok } from "@/lib/api/handler";
import { orgWhere } from "@/lib/core/tenant";
import {
  findDuplicateZoneEntry,
  validateZoneInput,
  type NormalizedZoneInput,
} from "@/lib/rates/zonesAndRatesUtils";
import {
  ensureZoneIsActiveColumn,
  normalizeZoneActive,
  ZONE_CHECK_SELECT_BASE,
  ZONE_CHECK_SELECT_WITH_ACTIVE,
} from "@/lib/rates/zoneSchemaGuard";

interface BulkEntryRaw {
  code?: unknown;
  country?: unknown;
  zone?: unknown;
  phoneCode?: unknown;
  isActive?: unknown;
}

export const POST = createHandler(
  { permission: "manage_statuses", errorMessage: "Failed to restore zone entries" },
  async ({ req, session }) => {
    const hasIsActive = await ensureZoneIsActiveColumn();
    const body = await req.json().catch(() => ({}));
    const service = String(body.service ?? "").trim().toLowerCase();
    const fallbackZone = String(body.targetZone ?? "").trim();
    const rawEntries: BulkEntryRaw[] = Array.isArray(body.entries) ? body.entries : [];

    if (!service) {
      return ok({ success: false, message: "Service is required." }, 400);
    }
    if (rawEntries.length === 0) {
      return ok({ success: false, message: "Select at least one country to restore." }, 400);
    }
    if (rawEntries.length > 500) {
      return ok({ success: false, message: "You can restore up to 500 countries at a time." }, 400);
    }

    const existingForService = hasIsActive
      ? (
          await prisma.zone.findMany({
            where: orgWhere(session, { service }),
            select: ZONE_CHECK_SELECT_WITH_ACTIVE,
          })
        ).map(normalizeZoneActive)
      : (
          await prisma.zone.findMany({
            where: orgWhere(session, { service }),
            select: ZONE_CHECK_SELECT_BASE,
          })
        ).map(normalizeZoneActive);

    const toInsert: NormalizedZoneInput[] = [];
    const acceptedForCheck: Array<{
      id?: number;
      code: string;
      country: string;
      zone: string;
      service: string;
      isActive?: boolean | null;
    }> = [...existingForService];

    let skippedDuplicates = 0;
    let skippedInvalid = 0;

    for (const raw of rawEntries) {
      const validated = validateZoneInput({
        service,
        code: raw?.code,
        country: raw?.country,
        phoneCode: raw?.phoneCode,
        zone: fallbackZone || raw?.zone,
        isActive: raw?.isActive,
      });
      if (!validated.ok) {
        skippedInvalid += 1;
        continue;
      }
      if (findDuplicateZoneEntry(acceptedForCheck, validated.data)) {
        skippedDuplicates += 1;
        continue;
      }
      toInsert.push(validated.data);
      acceptedForCheck.push(validated.data);
    }

    if (toInsert.length === 0) {
      return ok(
        {
          success: false,
          message:
            skippedDuplicates > 0
              ? "All selected countries are already assigned in this service."
              : "No valid countries to restore.",
          insertedCount: 0,
          skippedDuplicates,
          skippedInvalid,
        },
        409
      );
    }

    const created = await prisma.zone.createMany({
      data: toInsert.map((entry) => {
        const { isActive, ...baseData } = entry;
        return {
          ...baseData,
          organizationId: session.organizationId,
          ...(hasIsActive ? { isActive } : {}),
        };
      }),
      skipDuplicates: true,
    });

    const parts: string[] = [
      `Restored ${created.count} ${created.count === 1 ? "country" : "countries"}${fallbackZone ? ` to ${fallbackZone}` : ""}`,
    ];
    if (skippedDuplicates > 0) parts.push(`${skippedDuplicates} already assigned skipped`);
    if (skippedInvalid > 0) parts.push(`${skippedInvalid} invalid skipped`);

    return ok(
      {
        success: true,
        insertedCount: created.count,
        skippedDuplicates,
        skippedInvalid,
        message: `${parts.join(" · ")}.`,
      },
      201
    );
  }
);
