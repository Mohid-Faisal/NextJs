import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireApiSession } from "@/lib/auth/requireApiSession";
import { orgWhere } from "@/lib/tenant/prismaScope";
import { escapeCsvCell } from "@/lib/remoteAreas/remoteAreaUtils";

const MAX_EXPORT_ROWS = 50_000;

export async function GET(req: NextRequest) {
  try {
    const auth = await requireApiSession(req);
    if (auth.error) return auth.error;
    const session = auth.session;

    const { searchParams } = new URL(req.url);
    const company = (searchParams.get("company") || "").trim();
    const country = (searchParams.get("country") || "").trim();
    const entryType = (searchParams.get("entryType") || "all").trim();
    const search = (searchParams.get("search") || "").trim();

    const where: any = { ...orgWhere(session) };
    const andClauses: any[] = [];

    if (company) where.company = company;
    if (country) where.country = country;
    if (entryType === "city") {
      andClauses.push({ city: { not: null } }, { city: { not: "" } });
    } else if (entryType === "postal") {
      andClauses.push({ OR: [{ city: null }, { city: "" }] });
    }
    if (search) {
      andClauses.push({
        OR: [
          { company: { contains: search } },
          { country: { contains: search } },
          { iataCode: { contains: search } },
          { city: { contains: search } },
          { low: { contains: search } },
          { high: { contains: search } },
        ],
      });
    }
    if (andClauses.length > 0) where.AND = andClauses;

    const rows = await prisma.remoteArea.findMany({
      where,
      select: {
        company: true,
        country: true,
        iataCode: true,
        low: true,
        high: true,
        city: true,
        filename: true,
        uploadedAt: true,
      },
      orderBy: [{ company: "asc" }, { country: "asc" }, { low: "asc" }],
      take: MAX_EXPORT_ROWS,
    });

    const header = ["Company", "Country", "IATA Code", "Low", "High", "City", "Source File", "Uploaded At"];
    const csvLines = [
      header.map(escapeCsvCell).join(","),
      ...rows.map((r) =>
        [
          r.company,
          r.country,
          r.iataCode,
          r.low,
          r.high,
          r.city || "",
          r.filename || "",
          r.uploadedAt ? r.uploadedAt.toISOString() : "",
        ]
          .map(escapeCsvCell)
          .join(",")
      ),
    ];

    const safeTag = company
      ? company.replace(/[^a-z0-9]+/gi, "_").toLowerCase()
      : "all_carriers";

    return new NextResponse(csvLines.join("\n"), {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="remote_areas_${safeTag}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("Error exporting remote areas:", error);
    return NextResponse.json(
      {
        success: false,
        message: error instanceof Error ? error.message : "Failed to export CSV",
      },
      { status: 500 }
    );
  }
}
