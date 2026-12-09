import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { assertFolderInSpace, breadcrumbs, spaceFromUrl } from "@/lib/db/folders";
import { handle, json, parseBody, requireSession } from "@/lib/api/server";

// GET /api/folders?parentId=<id>&space=vault: contents of a folder (root when omitted).
export const GET = handle(async (req: Request) => {
  const s = await requireSession();
  const vault = spaceFromUrl(req);
  const parentId = new URL(req.url).searchParams.get("parentId") || null;
  await assertFolderInSpace(s.sub, parentId, vault);

  const [trail, folders, files] = await Promise.all([
    breadcrumbs(s.sub, parentId),
    prisma.folder.findMany({ where: { userId: s.sub, parentId, isVault: vault }, orderBy: { name: "asc" } }),
    prisma.file.findMany({
      where: { userId: s.sub, folderId: parentId, encrypted: vault, deletedAt: null },
      orderBy: { createdAt: "desc" },
      // chunk map included so a download click can open the save dialog immediately
      include: { chunks: { orderBy: { index: "asc" }, select: { index: true, messageId: true, size: true } } },
    }),
  ]);
  return json({ breadcrumbs: trail, folders, files });
});

const Body = z.object({
  name: z.string().trim().min(1).max(1024), // vault names arrive encrypted (longer)
  parentId: z.string().nullable().optional(),
  vault: z.boolean().optional(),
});

// POST /api/folders
export const POST = handle(async (req: Request) => {
  const s = await requireSession();
  const { name, parentId, vault = false } = await parseBody(req, Body);
  await assertFolderInSpace(s.sub, parentId, vault);
  const folder = await prisma.folder.create({
    data: { userId: s.sub, name, parentId: parentId ?? null, isVault: vault, encrypted: vault },
  });
  return json({ folder }, { status: 201 });
});
