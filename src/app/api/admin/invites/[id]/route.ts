import { randomBytes } from "node:crypto";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { handle, HttpError, json, parseBody, requireAdmin } from "@/lib/api/server";
import { actorById, logActivity } from "@/lib/activity";

type Ctx = { params: Promise<{ id: string }> };

const Patch = z.object({
  note: z.string().trim().max(100).nullable().optional(),
  // ISO date-time, or null for "never expires".
  expiresAt: z.iso.datetime().nullable().optional(),
  regenerate: z.boolean().optional(),
});

// PATCH /api/admin/invites/:id: edit the note, change the expiry, or issue a new code.
export const PATCH = handle(async (req: Request, { params }: Ctx) => {
  const me = await requireAdmin();
  const { id } = await params;
  const body = await parseBody(req, Patch);
  const invite = await prisma.invite.findUnique({ where: { id } });
  if (!invite) throw new HttpError(404, "not_found", "Invite not found.");
  if (invite.usedById && (body.expiresAt !== undefined || body.regenerate)) {
    throw new HttpError(400, "invite_used", "This invite has already been used.");
  }
  const updated = await prisma.invite.update({
    where: { id },
    data: {
      ...(body.note !== undefined ? { note: body.note || null } : {}),
      ...(body.expiresAt !== undefined ? { expiresAt: body.expiresAt ? new Date(body.expiresAt) : null } : {}),
      ...(body.regenerate ? { code: randomBytes(6).toString("base64url") } : {}),
    },
    include: { usedBy: { select: { firstName: true, username: true } } },
  });
  const actor = await actorById(me.sub);
  const about = { inviteCode: invite.code, inviteNote: updated.note };
  if (body.regenerate) await logActivity("invite.regenerated", { actor, data: { ...about, newCode: updated.code } });
  if (body.expiresAt !== undefined) await logActivity("invite.expiry", { actor, data: { ...about, until: body.expiresAt } });
  if (body.note !== undefined && body.note !== invite.note) await logActivity("invite.note", { actor, data: about });
  return json({ invite: updated });
});

// DELETE /api/admin/invites/:id: revoke an invite. A user who already joined with it keeps their account.
export const DELETE = handle(async (_req: Request, { params }: Ctx) => {
  const me = await requireAdmin();
  const { id } = await params;
  const invite = await prisma.invite.findUnique({ where: { id } });
  await prisma.invite.deleteMany({ where: { id } });
  if (invite) {
    await logActivity("invite.deleted", { actor: await actorById(me.sub), data: { inviteCode: invite.code, inviteNote: invite.note } });
  }
  return json({ ok: true });
});
