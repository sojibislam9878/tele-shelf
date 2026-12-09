import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { handle, json, parseBody, requireSession } from "@/lib/api/server";

const Body = z.object({ fileIds: z.array(z.string()).min(1).max(5000), folderId: z.string().nullable().optional() });

// POST /api/bin/restore { fileIds, folderId? }: back to where they were
// (or Files' top level if that folder was deleted). `folderId` moves them instead.
export const POST = handle(async (req: Request) => {
  const s = await requireSession();
  const { fileIds, folderId } = await parseBody(req, Body);
  const res = await prisma.file.updateMany({
    where: { id: { in: fileIds }, userId: s.sub, deletedAt: { not: null }, encrypted: false },
    data: { deletedAt: null, ...(folderId !== undefined ? { folderId } : {}) },
  });
  return json({ restored: res.count });
});
