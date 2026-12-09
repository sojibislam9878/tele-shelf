import { prisma } from "@/lib/db/prisma";
import { handle, json, requireSession } from "@/lib/api/server";

// GET /api/gallery/months: [{ month: "2026-12", count }] newest first, for the timeline scrubber.
// Months are in UTC; the client labels them, so a photo near midnight can land in the neighbour month.
export const GET = handle(async () => {
  const s = await requireSession();
  const rows = await prisma.$queryRaw<{ month: string; count: bigint }[]>`
    SELECT to_char(date_trunc('month', "takenAt"), 'YYYY-MM') AS month, count(*) AS count
    FROM "File"
    WHERE "userId" = ${s.sub}
      AND "encrypted" = false
      AND "archived" = false
      AND "deletedAt" IS NULL
      AND "takenAt" IS NOT NULL
      AND ("mimeType" LIKE 'image/%' OR "mimeType" LIKE 'video/%')
    GROUP BY 1
    ORDER BY 1 DESC`;
  return json({ months: rows.map((r) => ({ month: r.month, count: Number(r.count) })) });
});
