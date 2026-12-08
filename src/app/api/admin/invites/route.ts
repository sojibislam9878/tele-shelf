import { randomBytes } from "node:crypto";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { handle, json, parseBody, requireAdmin } from "@/lib/api/server";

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
  expiresInDays: z.number().int().min(1).max(365).optional(),
});

// POST /api/admin/invites: create a single-use invite code.
export const POST = handle(async (req: Request) => {
  await requireAdmin();
  const { note, expiresInDays } = await parseBody(req, Body);
  const invite = await prisma.invite.create({
    data: {
      code: randomBytes(6).toString("base64url"),
      note,
      expiresAt: expiresInDays ? new Date(Date.now() + expiresInDays * 86_400_000) : null,
    },
  });
  return json({ invite }, { status: 201 });
});
