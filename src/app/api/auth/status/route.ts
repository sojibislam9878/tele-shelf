import { prisma } from "@/lib/db/prisma";
import { signIn } from "@/lib/auth/accounts";
import { clearSessionCookie } from "@/lib/auth/session";
import { handle, HttpError, json, requireAnySession } from "@/lib/api/server";

// GET /api/auth/status: the signed-in user's verification status, read fresh from the database.
// Refreshes the session cookie when an admin has approved (or the status otherwise changed).
export const GET = handle(async () => {
  const s = await requireAnySession();
  const user = await prisma.user.findUnique({ where: { id: s.sub } });
  if (!user) {
    // Rejected (deleted) by an admin.
    await clearSessionCookie();
    throw new HttpError(401, "unauthorized");
  }
  if (user.status !== s.status || user.role !== s.role) await signIn(user);
  return json({ status: user.status, firstName: user.firstName, username: user.username });
});
