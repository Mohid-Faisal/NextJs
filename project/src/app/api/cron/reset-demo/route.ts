import { createHandler, ok } from "@/lib/api/handler";
import { resetDemoUserEntries } from "@/lib/auth/demoAccount";

export const GET = createHandler(
  { auth: "cron", errorMessage: "Failed to reset demo workspace" },
  async () => {
    await resetDemoUserEntries();
    return ok({
      success: true,
      message: "Demo workspace user entries reset successfully. Default sample entries preserved.",
      resetAt: new Date().toISOString(),
    });
  }
);
