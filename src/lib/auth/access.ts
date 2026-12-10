import "server-only";
import { prisma } from "@/lib/db/prisma";
import type { Access } from "./jwt";
import { adminTelegramIds } from "./session";

type AccessFields = { telegramId: bigint; role: "ADMIN" | "USER"; status: "PENDING" | "ACTIVE" | "SUSPENDED"; accessUntil: Date | null };

/**
 * Owners (super admins) are the Telegram IDs in ADMIN_TELEGRAM_IDS. They always have full access,
 * and no one can pause, demote or delete them from inside the app.
 */
export function isOwner(telegramId: bigint | string) {
  return adminTelegramIds().has(telegramId.toString());
}

export function effectiveAccess(u: AccessFields): Access {
  if (isOwner(u.telegramId)) return "ACTIVE";
  if (u.status !== "ACTIVE") return u.status;
  if (u.accessUntil && u.accessUntil <= new Date()) return "EXPIRED";
  return "ACTIVE";
}

// Per-instance cache, so each API call doesn't cost a database round trip.
// Admin changes made on this instance clear it at once; elsewhere they apply within CACHE_MS.
const CACHE_MS = 30_000;
const ACTIVE_EVERY_MS = 5 * 60_000;
const cache = new Map<string, { at: number; value: { access: Access; role: "ADMIN" | "USER" } | null }>();

/** The user's access and role from the database, or null if the account no longer exists. */
export async function currentAccess(userId: string) {
  const hit = cache.get(userId);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.value;
  const u = await prisma.user.findUnique({
    where: { id: userId },
    select: { telegramId: true, role: true, status: true, accessUntil: true, lastActiveAt: true },
  });
  const value = u ? { access: effectiveAccess(u), role: u.role } : null;
  // "Last active" for the admin dashboard, written at most every few minutes.
  if (u && (!u.lastActiveAt || Date.now() - u.lastActiveAt.getTime() > ACTIVE_EVERY_MS)) {
    await prisma.user.update({ where: { id: userId }, data: { lastActiveAt: new Date() } }).catch(() => {});
  }
  cache.set(userId, { at: Date.now(), value });
  if (cache.size > 5000) cache.clear();
  return value;
}

export function forgetAccess(userId: string) {
  cache.delete(userId);
}

export const ACCESS_MESSAGES: Record<Exclude<Access, "ACTIVE">, string> = {
  PENDING: "Your account is waiting for verification.",
  SUSPENDED: "Your access has been paused by the admin.",
  EXPIRED: "Your access has ended.",
};
