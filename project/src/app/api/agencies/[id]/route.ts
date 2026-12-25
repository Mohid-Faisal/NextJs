import { z } from "zod";
import { createBranchItemRoutes } from "@/lib/rates/parser";

export const { PUT, DELETE } = createBranchItemRoutes("agency", "Agency", {
  permission: "manage_services",
  rateLimit: { requests: 60, windowMs: 60_000 },
  bodySchema: z.object({ code: z.string().min(1).max(50), name: z.string().min(1).max(200) }),
});
