import { prisma } from "@/lib/db/prisma";
import { BIN_DAYS, CHUNKS } from "@/lib/db/media";
import { handle, json, requireSession } from "@/lib/api/server";

const PAGE = 120;

// GET /api/bin?cursor=<fileId>: files in the Bin, most recently deleted first.
export const GET = handle(async (req: Request) => {
  const s = await requireSession();
  const cursor = new URL(req.url).searchParams.get("cursor");
  const where = { userId: s.sub, deletedAt: { not: null } };
  const [files, total] = await Promise.all([
    prisma.file.findMany({
      where,
      orderBy: [{ deletedAt: "desc" }, { id: "desc" }],
      take: PAGE + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      include: CHUNKS,
    }),
    prisma.file.count({ where }),
  ]);
  const hasMore = files.length > PAGE;
  const page = hasMore ? files.slice(0, PAGE) : files;
  return json({ files: page, total, nextCursor: hasMore ? page[page.length - 1].id : null, retentionDays: BIN_DAYS });
});
