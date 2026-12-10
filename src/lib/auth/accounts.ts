import "server-only";
import { prisma } from "@/lib/db/prisma";
import type { Prisma, User } from "@/generated/prisma/client";
import { adminTelegramIds, setSessionCookie } from "./session";
import { effectiveAccess, forgetAccess } from "./access";
import { logActivity } from "@/lib/activity";

export type TelegramIdentity = { telegramId: string; firstName: string | null; username: string | null };

type Tx = Prisma.TransactionClient;

/** Returns the invite's id if the code is valid and unused, else null. */
export async function findUsableInvite(tx: Tx, code: string | undefined) {
  if (!code) return null;
  const invite = await tx.invite.findUnique({ where: { code } });
  if (!invite || invite.usedById || (invite.expiresAt && invite.expiresAt < new Date())) return null;
  return invite;
}

/**
 * Finds the user for a Telegram identity, or creates one. The single place accounts are
 * created.
 * New users are ACTIVE if they are an admin or bring a valid invite, otherwise PENDING
 * (signed in, but waiting for verification).
 */
export async function upsertTelegramUser(identity: TelegramIdentity, inviteCode?: string): Promise<User> {
  const telegramId = BigInt(identity.telegramId);
  const isAdmin = adminTelegramIds().has(identity.telegramId);
  // Set inside the transaction, logged after it commits.
  const pending: { event?: { type: string; data?: Record<string, unknown> } } = {};

  const user = await prisma.$transaction(async (tx) => {
    const existing = await tx.user.findUnique({ where: { telegramId } });
    if (existing) {
      let user = await tx.user.update({
        where: { id: existing.id },
        data: {
          firstName: identity.firstName ?? existing.firstName,
          username: identity.username ?? existing.username,
          ...(isAdmin ? { role: "ADMIN" as const, status: "ACTIVE" as const } : {}),
        },
      });
      // A pending user who arrives with a valid invite link gets verified.
      if (user.status === "PENDING" && inviteCode) {
        const activated = await activateWithInvite(tx, user.id, inviteCode);
        if (activated) {
          user = activated;
          pending.event = { type: "user.activated", data: { inviteCode } };
        }
      }
      return user;
    }

    const invite = isAdmin ? null : await findUsableInvite(tx, inviteCode);
    const created = await tx.user.create({
      data: {
        telegramId,
        firstName: identity.firstName,
        username: identity.username,
        role: isAdmin ? "ADMIN" : "USER",
        status: isAdmin || invite ? "ACTIVE" : "PENDING",
      },
    });
    if (invite) await tx.invite.update({ where: { id: invite.id }, data: { usedById: created.id } });
    pending.event = { type: created.status === "PENDING" ? "user.waiting" : "user.joined", data: invite ? { inviteNote: invite.note, inviteCode: invite.code } : {} };
    return created;
  });
  if (pending.event) await logActivity(pending.event.type, { target: user, data: pending.event.data });
  return user;
}

/** Consumes the invite and activates the user. Null if the code isn't usable. */
export async function activateWithInvite(tx: Tx, userId: string, code: string): Promise<User | null> {
  const invite = await findUsableInvite(tx, code);
  if (!invite) return null;
  // Guard against two people racing for the same code.
  const claimed = await tx.invite.updateMany({ where: { id: invite.id, usedById: null }, data: { usedById: userId } });
  if (claimed.count !== 1) return null;
  return tx.user.update({ where: { id: userId }, data: { status: "ACTIVE" } });
}

const claimsOf = (user: User) => ({ sub: user.id, tg: user.telegramId.toString(), role: user.role, status: effectiveAccess(user) });

/** Sets our session cookie for this user (route handlers returning plain Responses). */
export function signIn(user: User) {
  forgetAccess(user.id);
  return setSessionCookie(claimsOf(user));
}

