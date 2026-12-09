import { prisma } from "@/lib/db/prisma";
import { CHUNKS, MEDIA } from "@/lib/db/media";
import { handle, json, requireSession } from "@/lib/api/server";

// GET /api/places: cities with photos, each with a count and its newest photo as cover.
export const GET = handle(async () => {
  const s = await requireSession();
  const where = { userId: s.sub, encrypted: false, deletedAt: null, country: { not: null }, ...MEDIA };
  const groups = await prisma.file.groupBy({
    by: ["country", "city"],
    where,
    _count: { _all: true },
    _max: { takenAt: true },
    orderBy: { _count: { id: "desc" } },
  });
  const covers = await Promise.all(
    groups.map((g) =>
      prisma.file.findFirst({
        where: { ...where, country: g.country, city: g.city },
        orderBy: { takenAt: "desc" },
        include: CHUNKS,
      }),
    ),
  );
  return json({
    places: groups.map((g, i) => ({ country: g.country!, city: g.city, count: g._count._all, cover: covers[i] })),
  });
});
