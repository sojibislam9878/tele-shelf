import { prisma } from "@/lib/db/prisma";
import { handle, json, requireSession } from "@/lib/api/server";

// POST /api/faces/rescan: look for faces in every photo again (after detection improves).
// Faces are replaced photo by photo as the scan reaches them; named people keep their names.
export const POST = handle(async () => {
  const s = await requireSession();
  const { count } = await prisma.file.updateMany({ where: { userId: s.sub, facesScanned: true }, data: { facesScanned: false } });
  return json({ count });
});
