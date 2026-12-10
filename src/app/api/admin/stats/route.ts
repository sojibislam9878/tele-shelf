import { prisma } from "@/lib/db/prisma";
import { effectiveAccess } from "@/lib/auth/access";
import { handle, json, requireAdmin } from "@/lib/api/server";

const DAYS = 30;
const DAY = 86_400_000;

function kindOf(mime: string) {
  if (mime.startsWith("image/")) return "photos";
  if (mime.startsWith("video/")) return "videos";
  return "documents";
}

/** yyyy-mm-dd (UTC) */
const dayKey = (d: Date) => d.toISOString().slice(0, 10);

// GET /api/admin/stats: totals and 30-day trends for the admin overview. Counts and sizes only.
export const GET = handle(async () => {
  await requireAdmin();
  const today = new Date(new Date().toISOString().slice(0, 10) + "T00:00:00Z");
  const since = new Date(today.getTime() - (DAYS - 1) * DAY);
  const weekAgo = new Date(Date.now() - 7 * DAY);

  const [users, byMime, totals, before, daily, uploadsThisWeek, invites] = await Promise.all([
    prisma.user.findMany({ select: { telegramId: true, role: true, status: true, accessUntil: true, createdAt: true, lastActiveAt: true } }),
    prisma.file.groupBy({ by: ["mimeType"], where: { deletedAt: null }, _count: { _all: true }, _sum: { size: true } }),
    prisma.file.aggregate({ where: { deletedAt: null }, _count: { _all: true }, _sum: { size: true } }),
    // Storage already there when the 30-day window starts (files still present today).
    prisma.file.aggregate({ where: { deletedAt: null, createdAt: { lt: since } }, _sum: { size: true } }),
    prisma.$queryRaw<{ day: Date; n: number; bytes: bigint }[]>`
      select date_trunc('day', "createdAt" at time zone 'UTC') as day, count(*)::int as n, coalesce(sum(size), 0)::bigint as bytes
      from "File" where "createdAt" >= ${since} and "deletedAt" is null
      group by 1 order by 1`,
    prisma.file.count({ where: { createdAt: { gte: weekAgo } } }),
    prisma.invite.findMany({ select: { usedById: true, expiresAt: true } }),
  ]);

  const access = { PENDING: 0, ACTIVE: 0, SUSPENDED: 0, EXPIRED: 0 };
  for (const u of users) access[effectiveAccess(u)]++;

  const kinds = { photos: { count: 0, bytes: BigInt(0) }, videos: { count: 0, bytes: BigInt(0) }, documents: { count: 0, bytes: BigInt(0) } };
  for (const g of byMime) {
    const k = kinds[kindOf(g.mimeType)];
    k.count += g._count._all;
    k.bytes += g._sum.size ?? BigInt(0);
  }

  // One entry per day, including empty days; storage is cumulative.
  const byDay = new Map(daily.map((r) => [dayKey(new Date(r.day)), r]));
  let running = before._sum.size ?? BigInt(0);
  const days = Array.from({ length: DAYS }, (_, i) => {
    const key = dayKey(new Date(since.getTime() + i * DAY));
    const r = byDay.get(key);
    running += r?.bytes ?? BigInt(0);
    const signups = users.filter((u) => dayKey(u.createdAt) === key).length;
    return { day: key, uploads: r?.n ?? 0, uploadedBytes: r?.bytes ?? BigInt(0), storageBytes: running, signups };
  });

  const now = new Date();
  return json({
    people: {
      total: users.length,
      ...access,
      admins: users.filter((u) => u.role === "ADMIN").length,
      activeWeek: users.filter((u) => u.lastActiveAt && u.lastActiveAt >= weekAgo).length,
    },
    files: { count: totals._count._all, bytes: totals._sum.size ?? BigInt(0), kinds },
    uploadsThisWeek,
    days,
    invites: {
      total: invites.length,
      used: invites.filter((i) => i.usedById).length,
      open: invites.filter((i) => !i.usedById && (!i.expiresAt || i.expiresAt > now)).length,
      expired: invites.filter((i) => !i.usedById && i.expiresAt && i.expiresAt <= now).length,
    },
  });
});
