import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { CHUNKS } from "@/lib/db/media";
import { handle, json, parseBody, requireSession } from "@/lib/api/server";
import { assertFilesOwned } from "@/lib/db/albums";

// GET /api/albums: albums with item count and cover file, most recently changed first.
export const GET = handle(async () => {
  const s = await requireSession();
  const albums = await prisma.album.findMany({
    where: { userId: s.sub },
    orderBy: { updatedAt: "desc" },
    include: { _count: { select: { items: { where: { file: { deletedAt: null } } } } } },
  });
  // Cover: the chosen one, else the newest item.
  const covers = await Promise.all(
    albums.map((a) =>
      prisma.file.findFirst({
        where: a.coverFileId
          ? { id: a.coverFileId, deletedAt: null, albumItems: { some: { albumId: a.id } } }
          : { deletedAt: null, albumItems: { some: { albumId: a.id } } },
        orderBy: { takenAt: "desc" },
        include: CHUNKS,
      }),
    ),
  );
  return json({
    albums: albums.map((a, i) => ({
      id: a.id,
      name: a.name,
      count: a._count.items,
      cover: covers[i],
      updatedAt: a.updatedAt,
    })),
  });
});

const Create = z.object({ name: z.string().trim().min(1).max(200), fileIds: z.array(z.string()).max(5000).optional() });

// POST /api/albums { name, fileIds? }
export const POST = handle(async (req: Request) => {
  const s = await requireSession();
  const body = await parseBody(req, Create);
  const fileIds = body.fileIds ?? [];
  await assertFilesOwned(s.sub, fileIds);
  const album = await prisma.album.create({
    data: { userId: s.sub, name: body.name, items: { create: fileIds.map((fileId) => ({ fileId })) } },
  });
  return json({ album }, { status: 201 });
});
