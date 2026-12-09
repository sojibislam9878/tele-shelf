import { prisma } from "@/lib/db/prisma";
import { CHUNKS } from "@/lib/db/media";
import { handle, json, requireSession } from "@/lib/api/server";

// GET /api/meta/pending: photos whose EXIF location hasn't been read yet (for the Places backfill).
export const GET = handle(async () => {
  const s = await requireSession();
  const where = { userId: s.sub, encrypted: false, deletedAt: null, metaScanned: false, mimeType: { startsWith: "image/" } };
  const [files, remaining] = await Promise.all([
    prisma.file.findMany({ where, orderBy: { takenAt: "desc" }, take: 40, include: CHUNKS }),
    prisma.file.count({ where }),
  ]);
  return json({ files, remaining });
});
