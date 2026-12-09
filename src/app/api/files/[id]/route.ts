import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { assertFolderInSpace, messageIdsForFiles } from "@/lib/db/folders";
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
  name: z.string().trim().min(1).max(2048).optional(),
  folderId: z.string().nullable().optional(),
  starred: z.boolean().optional(),
  archived: z.boolean().optional(),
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
  const current = await ownedFile(s.sub, id);
  const { takenAt, ...body } = await parseBody(req, Patch);
  if (body.folderId !== undefined) await assertFolderInSpace(s.sub, body.folderId, current.encrypted);
  const file = await prisma.file.update({
    where: { id },
    data: { ...body, ...(takenAt ? { takenAt: new Date(takenAt) } : {}) },
  });
  return json({ file });
});

// DELETE /api/files/:id: moves a file to the Bin (messageIds: []).
// Vault files, files already in the Bin, and ?permanent=1 are deleted for good:
// then the Telegram message ids are returned for the client to delete.
export const DELETE = handle(async (req: Request, ctx: Ctx) => {
  const s = await requireSession();
  const { id } = await ctx.params;
  const file = await ownedFile(s.sub, id);
  const permanent = file.encrypted || !!file.deletedAt || new URL(req.url).searchParams.get("permanent") === "1";
  if (!permanent) {
    await prisma.file.update({ where: { id }, data: { deletedAt: new Date() } });
    return json({ messageIds: [], binned: true });
  }
  const messageIds = await messageIdsForFiles([id]);
  await prisma.file.delete({ where: { id } });
  return json({ messageIds, binned: false });
});
