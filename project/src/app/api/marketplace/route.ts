import { ok, withMarketplaceAuth } from "@/lib/api/handler";
import { snapshotForContext } from "@/lib/marketplace/store";

export const GET = withMarketplaceAuth(
  { skipBootstrap: true, loadVendor: false, errorMessage: "Failed to load marketplace data." },
  async (ctx) => ok(await snapshotForContext(ctx))
);
