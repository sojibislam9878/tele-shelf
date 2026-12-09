import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { messageIdsForFiles } from "@/lib/db/folders";
import { handle, json, parseBody, requireSession } from "@/lib/api/server";
import { BIN_DAYS } from "@/lib/db/media";

const Body = z.union([
  z.object({ fileIds: z.array(z.string()).min(1).max(5000) }),
  z.object({ all: z.literal(true) }),
  z.object({ expired: z.literal(true) }),
]);

// POST /api/bin/purge: deletes Bin files for good. Returns the Telegram message
// ids, which the browser then deletes from the storage channel.
export const POST = handle(async (req: Request) => {
  const s = await requireSession();
  const body = await parseBody(req, Body);
  const cutoff = new Date(Date.now() - BIN_DAYS * 24 * 60 * 60 * 1000);
  const files = await prisma.file.findMany({
    where: {
      userId: s.sub,
      deletedAt: "expired" in body ? { lt: cutoff } : { not: null },
      ...("fileIds" in body ? { id: { in: body.fileIds } } : {}),
    },
    select: { id: true },
    take: 2000,
  });
  const fileIds = files.map((f) => f.id);
  const messageIds = await messageIdsForFiles(fileIds);
  await prisma.file.deleteMany({ where: { id: { in: fileIds } } });
  return json({ purged: fileIds.length, messageIds });
});
