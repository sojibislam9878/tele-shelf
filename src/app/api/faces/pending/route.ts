import { prisma } from "@/lib/db/prisma";
import { CHUNKS, MEDIA } from "@/lib/db/media";
import { handle, json, requireSession } from "@/lib/api/server";

// GET /api/faces/pending: photos with a thumbnail that face detection hasn't seen yet.
export const GET = handle(async () => {
  const s = await requireSession();
  const where = { userId: s.sub, encrypted: false, deletedAt: null, facesScanned: false, thumbMsgId: { not: null }, ...MEDIA };
  const [files, remaining] = await Promise.all([
    prisma.file.findMany({ where, orderBy: { takenAt: "desc" }, take: 60, include: CHUNKS }),
    prisma.file.count({ where }),
  ]);
  return json({ files, remaining });
});
