import { createHandler, ok } from "@/lib/api/handler";
import { getSession } from "@/lib/core/auth";

export const GET = createHandler({ auth: "none" }, async ({ req }) => {
  const session = await getSession(req);
  if (!session) return ok({ authenticated: false }, 401);
  return ok({
    authenticated: true,
    user: {
      id: session.userId,
      name: session.name,
      email: session.email,
      organizationId: session.organizationId,
      orgRole: session.orgRole,
      platformRole: session.platformRole,
    },
  });
});
