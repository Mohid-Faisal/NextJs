import { NextResponse } from "next/server";
import { withMarketplaceAuth } from "@/lib/api/handler";
import { snapshotForContext } from "@/lib/marketplace/store";

export const GET = withMarketplaceAuth(
  { skipBootstrap: true, loadVendor: false, errorMessage: "Failed to load marketplace data." },
  async (ctx) =>
    NextResponse.json(await snapshotForContext(ctx), {
      headers: { "Cache-Control": "private, max-age=15, stale-while-revalidate=30" },
    })
);
