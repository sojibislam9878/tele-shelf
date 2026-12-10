import { randomBytes } from "node:crypto";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { handle, HttpError, json, parseBody, requireAdmin } from "@/lib/api/server";
import { actorById, logActivity } from "@/lib/activity";

// GET /api/admin/invites
export const GET = handle(async () => {
  await requireAdmin();
  const invites = await prisma.invite.findMany({
    orderBy: { createdAt: "desc" },
    include: { usedBy: { select: { firstName: true, username: true } } },
  });
  return json({ invites });
});

const Body = z.object({
  note: z.string().trim().max(100).optional(),
  // ISO date-time; null or missing = never expires.
  expiresAt: z.iso.datetime().nullable().optional(),
});

// POST /api/admin/invites: create a single-use invite code.
export const POST = handle(async (req: Request) => {
  const me = await requireAdmin();
  const { note, expiresAt } = await parseBody(req, Body);
  if (expiresAt && new Date(expiresAt) <= new Date()) {
    throw new HttpError(400, "invalid_expiry", "The expiry date must be in the future.");
  }
  const invite = await prisma.invite.create({
    data: {
      code: randomBytes(6).toString("base64url"),
      note,
      expiresAt: expiresAt ? new Date(expiresAt) : null,
    },
  });
  await logActivity("invite.created", {
    actor: await actorById(me.sub),
    data: { inviteCode: invite.code, inviteNote: invite.note, until: invite.expiresAt },
  });
  return json({ invite }, { status: 201 });
});
