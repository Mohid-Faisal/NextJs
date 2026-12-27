import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { createHandler } from "@/lib/api/handler";
import { orgWhere } from "@/lib/core/tenant";
import { escapeCsvCell } from "@/lib/rates/zonesAndRatesUtils";

export const GET = createHandler(
  { errorMessage: "Failed to export rate entries" },
  async ({ session, searchParams }) => {
    const vendor = (searchParams.get("vendor") || "").trim();
    const service = (searchParams.get("service") || "").trim();
    const docType = (searchParams.get("docType") || "").trim();
    const zone = (searchParams.get("zone") || "").trim();
    const search = (searchParams.get("search") || "").trim();

    const where = orgWhere(session, {
      ...(vendor ? { vendor } : {}),
      ...(service ? { service } : {}),
      ...(docType && docType !== "all" ? { docType } : {}),
      ...(zone ? { zone } : {}),
      ...(search
        ? {
            OR: [
              { zone: { contains: search } },
              { docType: { contains: search } },
              { vendor: { contains: search } },
              { service: { contains: search } },
            ],
          }
        : {}),
    });

    const rows = await prisma.rate.findMany({
      where,
      select: { vendor: true, service: true, docType: true, zone: true, weight: true, price: true },
      orderBy: [{ vendor: "asc" }, { service: "asc" }, { docType: "asc" }, { weight: "asc" }, { zone: "asc" }],
      take: 50000,
    });

    const header = ["Vendor", "Service", "Doc Type", "Zone", "Weight (kg)", "Price"].join(",");
    const body = rows
      .map((r) =>
        [r.vendor, r.service, r.docType, r.zone, r.weight, r.price].map(escapeCsvCell).join(",")
      )
      .join("\n");

    const csv = `${header}\n${body}`;
    const filename =
      vendor && service
        ? `rates-${vendor}-${service}.csv`
        : service
          ? `rates-${service}.csv`
          : "rates-all.csv";

    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename.replace(/[^a-zA-Z0-9._-]/g, "_")}"`,
      },
    });
  }
);
