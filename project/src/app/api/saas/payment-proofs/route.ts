import { prisma } from "@/lib/prisma";
import { createHandler, ok } from "@/lib/api/handler";

export const dynamic = "force-dynamic";

export const GET = createHandler(
  { auth: "superAdmin", errorMessage: "Failed to list payment proofs" },
  async () => {
    const proofs = await prisma.paymentProof.findMany({
      orderBy: { createdAt: "desc" },
      include: {
        organization: { select: { id: true, name: true, slug: true, status: true } },
        plan: { select: { id: true, name: true, code: true, priceMonthlyUsd: true } },
      },
    });
    return ok({ success: true, proofs });
  }
);
