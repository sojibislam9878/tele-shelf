import { z } from "zod";
import { signIn, upsertTelegramUser } from "@/lib/auth/accounts";
import { effectiveAccess } from "@/lib/auth/access";
import { verifyTelegramSession } from "@/lib/auth/telegram-verify";
import { handle, HttpError, json, parseBody } from "@/lib/api/server";

const Body = z.object({
  session: z.string().min(10).max(4096),
  inviteCode: z.string().trim().max(64).optional(),
});

// POST /api/auth/verify: exchange a Telegram session (used once, never stored) for our cookie.
// New users without a valid invite are created PENDING. Anyone not ACTIVE goes to the /pending page.
export const POST = handle(async (req: Request) => {
  const { session, inviteCode } = await parseBody(req, Body);

  let identity;
  try {
    identity = await verifyTelegramSession(session);
  } catch (e) {
    // Log only the error message, never the session.
    console.error("[auth/verify] Telegram verification failed:", (e as Error)?.message ?? e);
    throw new HttpError(401, "telegram_verify_failed", "Could not verify the Telegram session.");
  }

  const user = await upsertTelegramUser(
    { telegramId: identity.telegramId, firstName: identity.firstName ?? null, username: identity.username ?? null },
    inviteCode,
  );
  await signIn(user);
  return json({ user, access: effectiveAccess(user) });
});
