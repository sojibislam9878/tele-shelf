import { prisma } from "@/lib/db/prisma";
import { handle, json, requireSession } from "@/lib/api/server";

const PAGE = 120;

// GET /api/gallery?cursor=<fileId>: photos & videos across all folders, newest first.
export const GET = handle(async (req: Request) => {
  const s = await requireSession();
  const cursor = new URL(req.url).searchParams.get("cursor");

  const files = await prisma.file.findMany({
    where: {
      userId: s.sub,
      OR: [{ mimeType: { startsWith: "image/" } }, { mimeType: { startsWith: "video/" } }],
    },
    orderBy: [{ takenAt: "desc" }, { id: "desc" }],
    take: PAGE + 1,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    include: { chunks: { orderBy: { index: "asc" }, select: { index: true, messageId: true, size: true } } },
  });

  const hasMore = files.length > PAGE;
  const page = hasMore ? files.slice(0, PAGE) : files;
  return json({ files: page, nextCursor: hasMore ? page[page.length - 1].id : null });
});
