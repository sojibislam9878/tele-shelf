import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { assertAlbumOwned, assertFilesOwned } from "@/lib/db/albums";
import { handle, json, parseBody, requireSession } from "@/lib/api/server";

type Ctx = { params: Promise<{ id: string }> };
const Body = z.object({ fileIds: z.array(z.string()).min(1).max(5000) });

// POST: add files (already-present ones are skipped).
export const POST = handle(async (req: Request, { params }: Ctx) => {
  const s = await requireSession();
  const album = await assertAlbumOwned(s.sub, (await params).id);
  const { fileIds } = await parseBody(req, Body);
  await assertFilesOwned(s.sub, fileIds);
  const res = await prisma.albumItem.createMany({
    data: fileIds.map((fileId) => ({ albumId: album.id, fileId })),
    skipDuplicates: true,
  });
  await prisma.album.update({ where: { id: album.id }, data: { updatedAt: new Date() } });
  return json({ added: res.count });
});

// DELETE: remove files from the album (the files themselves stay).
export const DELETE = handle(async (req: Request, { params }: Ctx) => {
  const s = await requireSession();
  const album = await assertAlbumOwned(s.sub, (await params).id);
  const { fileIds } = await parseBody(req, Body);
  const res = await prisma.albumItem.deleteMany({ where: { albumId: album.id, fileId: { in: fileIds } } });
  if (album.coverFileId && fileIds.includes(album.coverFileId)) {
    await prisma.album.update({ where: { id: album.id }, data: { coverFileId: null } });
  }
  return json({ removed: res.count });
});
