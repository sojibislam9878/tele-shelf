import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { assertFolderOwned } from "@/lib/db/folders";
import { handle, json, parseBody, requireSession } from "@/lib/api/server";

const Body = z.object({
  parentId: z.string().nullable(),
  path: z.array(z.string().trim().min(1).max(255)).min(1).max(32),
});

// POST /api/folders/ensure: finds or creates a nested path (folder uploads).
// Returns the id of the deepest folder.
export const POST = handle(async (req: Request) => {
  const s = await requireSession();
  const { parentId, path } = await parseBody(req, Body);
  await assertFolderOwned(s.sub, parentId);

  let current: string | null = parentId;
  for (const name of path) {
    const existing: { id: string } | null = await prisma.folder.findFirst({
      where: { userId: s.sub, parentId: current, name },
      select: { id: true },
    });
    current = existing
      ? existing.id
      : (await prisma.folder.create({ data: { userId: s.sub, parentId: current, name }, select: { id: true } })).id;
  }
  return json({ folderId: current });
});
