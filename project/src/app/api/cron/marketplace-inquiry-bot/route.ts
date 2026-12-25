import { createHandler, ok } from "@/lib/api/handler";
import { ensureMarketplaceReady } from "@/lib/marketplace/store";
import { runMarketplaceInquiryBot } from "@/lib/marketplace/bot";

export const dynamic = "force-dynamic";

export const GET = createHandler(
  { auth: "cron", errorMessage: "Marketplace inquiry bot failed." },
  async () => {
    await ensureMarketplaceReady();
    return ok({ success: true, ...(await runMarketplaceInquiryBot()) });
  }
);
