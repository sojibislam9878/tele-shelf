import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { assertFolderOwned, messageIdsForFiles } from "@/lib/db/folders";
import { handle, HttpError, json, parseBody, requireSession } from "@/lib/api/server";

type Ctx = { params: Promise<{ id: string }> };

async function ownedFile(userId: string, id: string) {
  const file = await prisma.file.findFirst({
    where: { id, userId },
    include: { chunks: { orderBy: { index: "asc" } } },
  });
  if (!file) throw new HttpError(404, "file_not_found");
  return file;
}

// GET /api/files/:id: metadata + chunk map (needed to download).
export const GET = handle(async (_req: Request, ctx: Ctx) => {
  const s = await requireSession();
  const { id } = await ctx.params;
  return json({ file: await ownedFile(s.sub, id) });
});

const Patch = z.object({
  name: z.string().trim().min(1).max(1024).optional(),
  folderId: z.string().nullable().optional(),
  starred: z.boolean().optional(),
  // set by thumbnail backfill
  thumbMsgId: z.number().int().positive().optional(),
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
  takenAt: z.iso.datetime().optional(),
});

// PATCH /api/files/:id: rename, move, star, thumbnail backfill.
export const PATCH = handle(async (req: Request, ctx: Ctx) => {
  const s = await requireSession();
  const { id } = await ctx.params;
  await ownedFile(s.sub, id);
  const { takenAt, ...body } = await parseBody(req, Patch);
  if (body.folderId !== undefined) await assertFolderOwned(s.sub, body.folderId);
  const file = await prisma.file.update({
    where: { id },
    data: { ...body, ...(takenAt ? { takenAt: new Date(takenAt) } : {}) },
  });
  return json({ file });
});

// DELETE /api/files/:id: returns Telegram message ids for the client to delete.
export const DELETE = handle(async (_req: Request, ctx: Ctx) => {
  const s = await requireSession();
  const { id } = await ctx.params;
  await ownedFile(s.sub, id);
  const messageIds = await messageIdsForFiles([id]);
  await prisma.file.delete({ where: { id } });
  return json({ messageIds });
});
