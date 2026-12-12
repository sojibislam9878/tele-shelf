import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { forgetAccess, isOwner } from "@/lib/auth/access";
import { actorById, logActivity } from "@/lib/activity";
import { handle, HttpError, json, parseBody, requireAdmin } from "@/lib/api/server";
import { userReport } from "@/lib/admin/user-report";

type Ctx = { params: Promise<{ id: string }> };

/**
 * Loads the account an admin wants to change and applies the role rules:
 * nobody changes themselves or an owner; only owners change other admins.
 */
async function target(id: string, actor: { sub: string; owner: boolean }) {
  const user = await prisma.user.findUnique({ where: { id } });
  if (!user) throw new HttpError(404, "not_found", "User not found.");
  if (user.id === actor.sub) throw new HttpError(400, "self", "You can't change your own access.");
  if (isOwner(user.telegramId)) throw new HttpError(403, "owner", "Owners can't be changed from the app.");
  if (user.role === "ADMIN" && !actor.owner) throw new HttpError(403, "owner_only", "Only an owner can change another admin.");
  return user;
}

// GET /api/admin/users/:id: everything about one account (counts, sizes, dates; never file names).
// Admins see everyone except owners; owners see everyone.
export const GET = handle(async (_req: Request, { params }: Ctx) => {
  const me = await requireAdmin();
  const report = await userReport((await params).id, me.sub);
  if (!report) throw new HttpError(404, "not_found", "User not found.");
  if (report.user.isOwner && !me.owner && !report.user.isMe) {
    throw new HttpError(403, "owner_only", "Only an owner can see an owner's details.");
  }
  return json({ ...report, viewerIsOwner: me.owner });
});

const Patch = z
  .object({
    // ACTIVE approves a waiting account or restores a suspended one.
    status: z.enum(["ACTIVE", "SUSPENDED"]).optional(),
    // ISO date-time, or null for no limit.
    accessUntil: z.iso.datetime().nullable().optional(),
    role: z.enum(["ADMIN", "USER"]).optional(),
  })
  .refine((b) => Object.keys(b).length > 0, "Nothing to change");

// PATCH /api/admin/users/:id: approve, pause/restore, set an access end date (admins), or change role (owners).
export const PATCH = handle(async (req: Request, { params }: Ctx) => {
  const me = await requireAdmin();
  const user = await target((await params).id, me);
  const body = await parseBody(req, Patch);
  if (body.role && !me.owner) throw new HttpError(403, "owner_only", "Only an owner can change roles.");
  await prisma.user.update({
    where: { id: user.id },
    data: {
      ...(body.status ? { status: body.status } : {}),
      ...(body.accessUntil !== undefined ? { accessUntil: body.accessUntil ? new Date(body.accessUntil) : null } : {}),
      ...(body.role ? { role: body.role } : {}),
    },
  });
  forgetAccess(user.id);

  const actor = await actorById(me.sub);
  if (body.status === "ACTIVE") await logActivity(user.status === "PENDING" ? "user.approved" : "user.restored", { actor, target: user });
  if (body.status === "SUSPENDED") await logActivity("user.paused", { actor, target: user });
  if (body.accessUntil !== undefined) {
    await logActivity(body.accessUntil ? "user.access_until" : "user.access_unlimited", { actor, target: user, data: { until: body.accessUntil } });
  }
  if (body.role && body.role !== user.role) await logActivity("user.role", { actor, target: user, data: { role: body.role } });
  return json({ ok: true });
});

// DELETE /api/admin/users/:id: admins can decline a waiting account; only owners delete real accounts.
// Removes the Tele-Shelf account and its data (folders, albums, file list); the files stay in that person's Telegram.
export const DELETE = handle(async (_req: Request, { params }: Ctx) => {
  const me = await requireAdmin();
  const user = await target((await params).id, me);
  if (user.status !== "PENDING" && !me.owner) throw new HttpError(403, "owner_only", "Only an owner can delete accounts.");
  await prisma.user.delete({ where: { id: user.id } });
  forgetAccess(user.id);
  await logActivity(user.status === "PENDING" ? "user.declined" : "user.deleted", { actor: await actorById(me.sub), target: user });
  return json({ ok: true });
});
