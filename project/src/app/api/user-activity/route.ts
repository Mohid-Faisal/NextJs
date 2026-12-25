import { createHandler, ok } from "@/lib/api/handler";

const activeUsers = new Map<string, { userId: number; lastActivity: Date }>();

function pruneStale() {
  const cutoff = Date.now() - 30 * 60 * 1000;
  for (const [key, val] of activeUsers.entries()) {
    if (val.lastActivity.getTime() < cutoff) activeUsers.delete(key);
  }
}

export const POST = createHandler({ auth: "session" }, async ({ session }) => {
  activeUsers.set(`user:${session.userId}`, { userId: session.userId, lastActivity: new Date() });
  pruneStale();
  return ok({ success: true, activeUsers: activeUsers.size });
});

export const GET = createHandler({ auth: "none" }, async () => {
  pruneStale();
  const uniqueUsers = new Set(Array.from(activeUsers.values()).map((v) => v.userId));
  return ok({ activeUsers: uniqueUsers.size, totalSessions: activeUsers.size });
});
