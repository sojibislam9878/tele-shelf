import { prisma } from "@/lib/db/prisma";
import { handle, json, requireSession } from "@/lib/api/server";

// GET /api/folders/all: flat list of every folder (for the move picker).
export const GET = handle(async () => {
  const s = await requireSession();
  const folders = await prisma.folder.findMany({
    where: { userId: s.sub },
    select: { id: true, name: true, parentId: true },
    orderBy: { name: "asc" },
  });
  return json({ folders });
});
