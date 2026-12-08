import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { adminTelegramIds, setSessionCookie } from "@/lib/auth/session";
import { verifyTelegramSession } from "@/lib/auth/telegram-verify";
import { handle, HttpError, json, parseBody } from "@/lib/api/server";

const Body = z.object({
  session: z.string().min(10).max(4096),
  inviteCode: z.string().trim().max(64).optional(),
});

// POST /api/auth/verify: exchange a Telegram session (used once, never stored) for our cookie.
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

  const telegramId = BigInt(identity.telegramId);
  const isAdmin = adminTelegramIds().has(identity.telegramId);
  const existing = await prisma.user.findUnique({ where: { telegramId } });

  const user = await prisma.$transaction(async (tx) => {
    if (existing) {
      return tx.user.update({
        where: { id: existing.id },
        data: {
          firstName: identity.firstName,
          username: identity.username,
          ...(isAdmin ? { role: "ADMIN" as const } : {}),
        },
      });
    }

    // New user: must be an admin or bring a valid, unused invite.
    let inviteId: string | null = null;
    if (!isAdmin) {
      if (!inviteCode) throw new HttpError(403, "invite_required", "This app is invite-only.");
      const invite = await tx.invite.findUnique({ where: { code: inviteCode } });
      if (!invite || invite.usedById || (invite.expiresAt && invite.expiresAt < new Date())) {
        throw new HttpError(403, "invite_invalid", "Invite code is invalid, used, or expired.");
      }
      inviteId = invite.id;
    }

    const created = await tx.user.create({
      data: {
        telegramId,
        firstName: identity.firstName,
        username: identity.username,
        role: isAdmin ? "ADMIN" : "USER",
      },
    });
    if (inviteId) await tx.invite.update({ where: { id: inviteId }, data: { usedById: created.id } });
    return created;
  });

  await setSessionCookie({ sub: user.id, tg: identity.telegramId, role: user.role });
  return json({ user });
});
