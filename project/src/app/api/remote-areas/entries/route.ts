import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireApiSession } from "@/lib/auth/requireApiSession";
import { validateRemoteAreaInput } from "@/lib/remoteAreas/remoteAreaUtils";

export async function POST(req: NextRequest) {
  try {
    const auth = await requireApiSession(req);
    if (auth.error) return auth.error;
    const session = auth.session;

    const body = await req.json();
    const checked = validateRemoteAreaInput(body);
    if (!checked.valid || !checked.normalized) {
      return NextResponse.json(
        { success: false, message: checked.error || "Invalid remote area rule." },
        { status: 400 }
      );
    }

    const created = await prisma.remoteArea.create({
      data: {
        organizationId: session.organizationId,
        company: checked.normalized.company,
        country: checked.normalized.country,
        iataCode: checked.normalized.iataCode,
        low: checked.normalized.low,
        high: checked.normalized.high,
        city: checked.normalized.city,
        filename: "Manual Entry",
      },
    });

    return NextResponse.json({
      success: true,
      message: "Remote area rule added successfully.",
      entry: created,
    });
  } catch (error) {
    console.error("Error creating remote area rule:", error);
    return NextResponse.json(
      {
        success: false,
        message: error instanceof Error ? error.message : "Failed to create rule",
      },
      { status: 500 }
    );
  }
}
