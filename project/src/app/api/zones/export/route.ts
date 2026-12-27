import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { createHandler } from "@/lib/api/handler";
import { orgWhere } from "@/lib/core/tenant";
import { escapeCsvCell } from "@/lib/rates/zonesAndRatesUtils";
import {
  ensureZoneIsActiveColumn,
  normalizeZoneActive,
  ZONE_SELECT_BASE,
  ZONE_SELECT_WITH_ACTIVE,
} from "@/lib/rates/zoneSchemaGuard";

export const GET = createHandler(
  { errorMessage: "Failed to export zone mappings" },
  async ({ session, searchParams }) => {
    const hasIsActive = await ensureZoneIsActiveColumn();
    const service = (searchParams.get("service") || "").trim().toLowerCase();
    const zone = (searchParams.get("zone") || "").trim();
    const status = (searchParams.get("status") || "").trim().toLowerCase();
    const search = (searchParams.get("search") || "").trim();

    const where = orgWhere(session, {
      ...(service ? { service } : {}),
      ...(zone ? { zone } : {}),
      ...(hasIsActive && status === "active"
        ? { isActive: true }
        : hasIsActive && status === "inactive"
          ? { isActive: false }
          : {}),
      ...(search
        ? {
            OR: [
              { code: { contains: search } },
              { country: { contains: search } },
              { zone: { contains: search } },
              { phoneCode: { contains: search } },
            ],
          }
        : {}),
    });

    const rows =
      !hasIsActive && status === "inactive"
        ? []
        : hasIsActive
          ? (
              await prisma.zone.findMany({
                where,
                select: ZONE_SELECT_WITH_ACTIVE,
                orderBy: [{ service: "asc" }, { zone: "asc" }, { country: "asc" }],
                take: 25000,
              })
            ).map(normalizeZoneActive)
          : (
              await prisma.zone.findMany({
                where,
                select: ZONE_SELECT_BASE,
                orderBy: [{ service: "asc" }, { zone: "asc" }, { country: "asc" }],
                take: 25000,
              })
            ).map(normalizeZoneActive);

    const header = ["Service", "Code", "Country", "Zone", "Phone Code", "Status"].join(",");
    const body = rows
      .map((r) =>
        [
          r.service,
          r.code,
          r.country,
          r.zone,
          r.phoneCode ?? "",
          r.isActive === false ? "Inactive" : "Active",
        ]
          .map(escapeCsvCell)
          .join(",")
      )
      .join("\n");

    const csv = `${header}\n${body}`;
    const filename = service ? `zones-${service}.csv` : "zones-all.csv";

    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename.replace(/[^a-zA-Z0-9._-]/g, "_")}"`,
      },
    });
  }
);
