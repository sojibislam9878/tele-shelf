import { prisma } from "@/lib/db/prisma";
import { spaceFromUrl } from "@/lib/db/folders";
import { handle, json, requireSession } from "@/lib/api/server";

// GET /api/folders/all?space=vault: flat list of every folder in a space (for the move picker).
export const GET = handle(async (req: Request) => {
  const s = await requireSession();
  const folders = await prisma.folder.findMany({
    where: { userId: s.sub, isVault: spaceFromUrl(req) },
    select: { id: true, name: true, parentId: true },
    orderBy: { name: "asc" },
  });
  return json({ folders });
});
