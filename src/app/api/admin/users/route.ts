import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { effectiveAccess, isOwner } from "@/lib/auth/access";
import { actorById, logActivity } from "@/lib/activity";
import { handle, HttpError, json, parseBody, requireAdmin } from "@/lib/api/server";

// GET /api/admin/users: every account with its storage totals (counts and sizes only, never file names).
export const GET = handle(async () => {
  const me = await requireAdmin();
  const [users, storage] = await Promise.all([
    prisma.user.findMany({
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        telegramId: true,
        firstName: true,
        username: true,
        role: true,
        status: true,
        accessUntil: true,
        createdAt: true,
        lastActiveAt: true,
        invite: { select: { code: true, note: true } },
      },
    }),
    prisma.file.groupBy({ by: ["userId"], where: { deletedAt: null }, _count: { _all: true }, _sum: { size: true } }),
  ]);
  const byUser = new Map(storage.map((g) => [g.userId, { fileCount: g._count._all, bytes: g._sum.size ?? BigInt(0) }]));
  const rows = users.map((u) => ({
    ...u,
    access: effectiveAccess(u),
    fileCount: byUser.get(u.id)?.fileCount ?? 0,
    bytes: byUser.get(u.id)?.bytes ?? BigInt(0),
    isOwner: isOwner(u.telegramId),
    isMe: u.id === me.sub,
  }));
  return json({ users: rows, viewerIsOwner: me.owner });
});

const Body = z.object({
  telegramId: z.string().regex(/^\d{1,20}$/, "Telegram ID must be a number"),
  firstName: z.string().trim().max(100).nullable().optional(),
  username: z.string().trim().max(64).nullable().optional(),
  role: z.enum(["ADMIN", "USER"]).default("USER"),
  // ISO date-time, or null for no limit.
  accessUntil: z.iso.datetime().nullable().optional(),
});

// POST /api/admin/users: pre-approve someone by Telegram ID. When they first sign in with their
// phone number, the account is found by that ID and they go straight in.
export const POST = handle(async (req: Request) => {
  const me = await requireAdmin();
  const body = await parseBody(req, Body);
  if (body.role === "ADMIN" && !me.owner) throw new HttpError(403, "owner_only", "Only an owner can add admins.");
  const telegramId = BigInt(body.telegramId);
  if (telegramId <= BigInt(0)) throw new HttpError(400, "invalid_body", "Telegram ID must be positive");
  const existing = await prisma.user.findUnique({ where: { telegramId } });
  if (existing) throw new HttpError(409, "exists", "This person already has a Tele-Shelf account.");
  const user = await prisma.user.create({
    data: {
      telegramId,
      firstName: body.firstName || null,
      username: body.username?.replace(/^@/, "") || null,
      role: body.role,
      status: "ACTIVE",
      accessUntil: body.accessUntil ? new Date(body.accessUntil) : null,
    },
  });
  await logActivity("user.added", {
    actor: await actorById(me.sub),
    target: user,
    data: { role: user.role, until: body.accessUntil ?? null },
  });
  return json({ id: user.id }, { status: 201 });
});
