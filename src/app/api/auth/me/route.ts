import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { isOwner } from "@/lib/auth/access";
import { handle, HttpError, json, parseBody, requireSession } from "@/lib/api/server";

// GET /api/auth/me: current user (incl. storage channel, so the client can address it).
export const GET = handle(async () => {
  const s = await requireSession();
  const user = await prisma.user.findUnique({ where: { id: s.sub } });
  if (!user) throw new HttpError(401, "unauthorized");
  return json({ user: { ...user, isOwner: isOwner(user.telegramId) } });
});

const Body = z.object({
  storageChannel: z.string().regex(/^\d+$/),
  storageHash: z.string().regex(/^-?\d+$/),
});

// PATCH /api/auth/me: record the user's Telegram storage channel (set once on first login).
export const PATCH = handle(async (req: Request) => {
  const s = await requireSession();
  const body = await parseBody(req, Body);
  const user = await prisma.user.update({
    where: { id: s.sub },
    data: { storageChannel: BigInt(body.storageChannel), storageHash: BigInt(body.storageHash) },
  });
  return json({ user: { ...user, isOwner: isOwner(user.telegramId) } });
});
