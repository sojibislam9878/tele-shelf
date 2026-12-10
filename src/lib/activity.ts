import "server-only";
import { prisma } from "@/lib/db/prisma";
import type { Prisma } from "@/generated/prisma/client";

type Person = { id: string; firstName: string | null; username: string | null; telegramId?: bigint };

export const nameOf = (u: Person) => u.firstName ?? (u.username ? `@${u.username}` : u.telegramId ? `User ${u.telegramId}` : "Someone");

/**
 * Records an entry for the admin activity feed. Never throws: a failed log
 * must not undo the action it describes.
 */
export async function logActivity(
  type: string,
  opts: { actor?: Person | null; target?: Person | null; data?: Record<string, unknown> } = {},
) {
  try {
    await prisma.activity.create({
      data: {
        type,
        actorId: opts.actor?.id ?? null,
        targetId: opts.target?.id ?? null,
        data: {
          ...(opts.actor ? { actorName: nameOf(opts.actor) } : {}),
          ...(opts.target ? { targetName: nameOf(opts.target) } : {}),
          ...opts.data,
        } as Prisma.InputJsonObject,
      },
    });
  } catch (e) {
    console.error("[activity] could not log", type, (e as Error).message);
  }
}

/** The acting admin, for log entries. */
export function actorById(id: string) {
  return prisma.user.findUnique({ where: { id }, select: { id: true, firstName: true, username: true, telegramId: true } });
}
