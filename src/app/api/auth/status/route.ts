import { prisma } from "@/lib/db/prisma";
import { signIn } from "@/lib/auth/accounts";
import { effectiveAccess } from "@/lib/auth/access";
import { clearSessionCookie } from "@/lib/auth/session";
import { handle, HttpError, json, requireAnySession } from "@/lib/api/server";

// GET /api/auth/status: the signed-in user's access, read fresh from the database.
// Refreshes the session cookie when it changed (approved, suspended, expired, role changed).
export const GET = handle(async () => {
  const s = await requireAnySession();
  const user = await prisma.user.findUnique({ where: { id: s.sub } });
  if (!user) {
    // Declined or deleted by an admin.
    await clearSessionCookie();
    throw new HttpError(401, "unauthorized");
  }
  const access = effectiveAccess(user);
  if (access !== s.status || user.role !== s.role) await signIn(user);
  return json({ access, accessUntil: user.accessUntil, firstName: user.firstName, username: user.username });
});
