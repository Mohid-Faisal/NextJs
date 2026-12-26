import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireApiSession } from "@/lib/auth/requireApiSession";
import { orgWhere } from "@/lib/tenant/prismaScope";
import { validateRemoteAreaInput } from "@/lib/remoteAreas/remoteAreaUtils";

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireApiSession(req);
    if (auth.error) return auth.error;
    const session = auth.session;

    const { id } = await params;
    const entryId = parseInt(id, 10);
    if (isNaN(entryId) || entryId <= 0) {
      return NextResponse.json({ success: false, message: "Invalid entry ID" }, { status: 400 });
    }

    const existing = await prisma.remoteArea.findFirst({
      where: orgWhere(session, { id: entryId }),
      select: { id: true },
    });
    if (!existing) {
      return NextResponse.json({ success: false, message: "Entry not found" }, { status: 404 });
    }

    const body = await req.json();
    const checked = validateRemoteAreaInput(body);
    if (!checked.valid || !checked.normalized) {
      return NextResponse.json(
        { success: false, message: checked.error || "Invalid remote area rule." },
        { status: 400 }
      );
    }

    const updated = await prisma.remoteArea.update({
      where: { id: entryId },
      data: {
        company: checked.normalized.company,
        country: checked.normalized.country,
        iataCode: checked.normalized.iataCode,
        low: checked.normalized.low,
        high: checked.normalized.high,
        city: checked.normalized.city,
      },
    });

    return NextResponse.json({
      success: true,
      message: "Remote area rule updated.",
      entry: updated,
    });
  } catch (error) {
    console.error("Error updating remote area rule:", error);
    return NextResponse.json(
      {
        success: false,
        message: error instanceof Error ? error.message : "Failed to update rule",
      },
      { status: 500 }
    );
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireApiSession(req);
    if (auth.error) return auth.error;
    const session = auth.session;

    const { id } = await params;
    const entryId = parseInt(id, 10);
    if (isNaN(entryId) || entryId <= 0) {
      return NextResponse.json({ success: false, message: "Invalid entry ID" }, { status: 400 });
    }

    const existing = await prisma.remoteArea.findFirst({
      where: orgWhere(session, { id: entryId }),
      select: { id: true },
    });
    if (!existing) {
      return NextResponse.json({ success: false, message: "Entry not found" }, { status: 404 });
    }

    await prisma.remoteArea.delete({ where: { id: entryId } });

    return NextResponse.json({
      success: true,
      message: "Remote area rule deleted.",
    });
  } catch (error) {
    console.error("Error deleting remote area rule:", error);
    return NextResponse.json(
      {
        success: false,
        message: error instanceof Error ? error.message : "Failed to delete rule",
      },
      { status: 500 }
    );
  }
}
