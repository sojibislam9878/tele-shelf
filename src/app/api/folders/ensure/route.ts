import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { assertFolderInSpace } from "@/lib/db/folders";
import { handle, json, parseBody, requireSession } from "@/lib/api/server";

const Body = z.object({
  parentId: z.string().nullable(),
  path: z.array(z.string().trim().min(1).max(255)).min(1).max(32),
});

// POST /api/folders/ensure: finds or creates a nested path (folder uploads, normal Files only).
// Vault folder names are encrypted with random IVs, so the server can't match them;
// the Vault creates its folders client-side instead. Returns the id of the deepest folder.
export const POST = handle(async (req: Request) => {
  const s = await requireSession();
  const { parentId, path } = await parseBody(req, Body);
  await assertFolderInSpace(s.sub, parentId, false);

  let current: string | null = parentId;
  for (const name of path) {
    const existing: { id: string } | null = await prisma.folder.findFirst({
      where: { userId: s.sub, parentId: current, name, isVault: false },
      select: { id: true },
    });
    current = existing
      ? existing.id
      : (await prisma.folder.create({ data: { userId: s.sub, parentId: current, name }, select: { id: true } })).id;
  }
  return json({ folderId: current });
});
