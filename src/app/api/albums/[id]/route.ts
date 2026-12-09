import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { assertAlbumOwned } from "@/lib/db/albums";
import { handle, HttpError, json, parseBody, requireSession } from "@/lib/api/server";

type Ctx = { params: Promise<{ id: string }> };

export const GET = handle(async (_req: Request, { params }: Ctx) => {
  const s = await requireSession();
  const album = await assertAlbumOwned(s.sub, (await params).id);
  const count = await prisma.albumItem.count({ where: { albumId: album.id, file: { deletedAt: null } } });
  return json({ album: { id: album.id, name: album.name, coverFileId: album.coverFileId, count } });
});

const Patch = z.object({ name: z.string().trim().min(1).max(200).optional(), coverFileId: z.string().nullable().optional() });

export const PATCH = handle(async (req: Request, { params }: Ctx) => {
  const s = await requireSession();
  const album = await assertAlbumOwned(s.sub, (await params).id);
  const body = await parseBody(req, Patch);
  if (body.coverFileId) {
    const inAlbum = await prisma.albumItem.findUnique({ where: { albumId_fileId: { albumId: album.id, fileId: body.coverFileId } } });
    if (!inAlbum) throw new HttpError(400, "bad_request", "The cover must be in the album");
  }
  const updated = await prisma.album.update({ where: { id: album.id }, data: body });
  return json({ album: updated });
});

// Deleting an album never deletes its photos.
export const DELETE = handle(async (_req: Request, { params }: Ctx) => {
  const s = await requireSession();
  const album = await assertAlbumOwned(s.sub, (await params).id);
  await prisma.album.delete({ where: { id: album.id } });
  return json({ ok: true });
});
