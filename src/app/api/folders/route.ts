import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { assertFolderOwned, breadcrumbs } from "@/lib/db/folders";
import { handle, json, parseBody, requireSession } from "@/lib/api/server";

// GET /api/folders?parentId=<id>: contents of a folder (root when omitted).
export const GET = handle(async (req: Request) => {
  const s = await requireSession();
  const parentId = new URL(req.url).searchParams.get("parentId") || null;
  await assertFolderOwned(s.sub, parentId);

  const [trail, folders, files] = await Promise.all([
    breadcrumbs(s.sub, parentId),
    prisma.folder.findMany({ where: { userId: s.sub, parentId }, orderBy: { name: "asc" } }),
    prisma.file.findMany({
      where: { userId: s.sub, folderId: parentId },
      orderBy: { createdAt: "desc" },
      // chunk map included so a download click can open the save dialog immediately
      include: { chunks: { orderBy: { index: "asc" }, select: { index: true, messageId: true, size: true } } },
    }),
  ]);
  return json({ breadcrumbs: trail, folders, files });
});

const Body = z.object({
  name: z.string().trim().min(1).max(255),
  parentId: z.string().nullable().optional(),
});

// POST /api/folders
export const POST = handle(async (req: Request) => {
  const s = await requireSession();
  const { name, parentId } = await parseBody(req, Body);
  await assertFolderOwned(s.sub, parentId);
  const folder = await prisma.folder.create({ data: { userId: s.sub, name, parentId: parentId ?? null } });
  return json({ folder }, { status: 201 });
});
