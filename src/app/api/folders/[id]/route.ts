import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { assertFolderOwned, folderSubtreeIds, messageIdsForFiles } from "@/lib/db/folders";
import { handle, HttpError, json, parseBody, requireSession } from "@/lib/api/server";

type Ctx = { params: Promise<{ id: string }> };

const Patch = z.object({
  name: z.string().trim().min(1).max(255).optional(),
  parentId: z.string().nullable().optional(),
});

// PATCH /api/folders/:id: rename and/or move.
export const PATCH = handle(async (req: Request, ctx: Ctx) => {
  const s = await requireSession();
  const { id } = await ctx.params;
  await assertFolderOwned(s.sub, id);
  const body = await parseBody(req, Patch);

  if (body.parentId !== undefined && body.parentId !== null) {
    await assertFolderOwned(s.sub, body.parentId);
    const subtree = await folderSubtreeIds(s.sub, id);
    if (subtree.includes(body.parentId)) throw new HttpError(400, "invalid_move", "Can't move a folder into itself.");
  }

  const folder = await prisma.folder.update({ where: { id }, data: body });
  return json({ folder });
});

// DELETE /api/folders/:id: deletes the subtree's metadata and returns the
// Telegram message ids the client must delete from the storage channel.
export const DELETE = handle(async (_req: Request, ctx: Ctx) => {
  const s = await requireSession();
  const { id } = await ctx.params;
  await assertFolderOwned(s.sub, id);

  const folderIds = await folderSubtreeIds(s.sub, id);
  const files = await prisma.file.findMany({ where: { userId: s.sub, folderId: { in: folderIds } }, select: { id: true } });
  const fileIds = files.map((f) => f.id);
  const messageIds = await messageIdsForFiles(fileIds);

  await prisma.$transaction([
    prisma.file.deleteMany({ where: { id: { in: fileIds } } }),
    prisma.folder.delete({ where: { id } }), // children cascade
  ]);
  return json({ messageIds });
});
