import { prisma } from "@/lib/db/prisma";
import { CHUNKS, DOCUMENTS, MEDIA, SCREENSHOTS } from "@/lib/db/media";
import { handle, json, requireSession } from "@/lib/api/server";

// GET /api/collections: counts and a cover for each collection (the mobile Collections page).
export const GET = handle(async () => {
  const s = await requireSession();
  const base = { userId: s.sub, encrypted: false, deletedAt: null };
  const newest = (where: object) =>
    prisma.file.findFirst({ where: { ...base, ...where }, orderBy: { takenAt: "desc" }, include: CHUNKS });
  const [favourites, favouritesCover, screenshots, screenshotsCover, documents, albums, people, places] = await Promise.all([
    prisma.file.count({ where: { ...base, starred: true } }),
    newest({ starred: true, ...MEDIA }),
    prisma.file.count({ where: { ...base, ...SCREENSHOTS } }),
    newest(SCREENSHOTS),
    prisma.file.count({ where: { ...base, ...DOCUMENTS } }),
    prisma.album.count({ where: { userId: s.sub } }),
    prisma.person.count({ where: { userId: s.sub, hidden: false, faces: { some: { file: { deletedAt: null } } } } }),
    prisma.file.groupBy({ by: ["country", "city"], where: { ...base, country: { not: null } } }),
  ]);
  return json({
    favourites: { count: favourites, cover: favouritesCover },
    screenshots: { count: screenshots, cover: screenshotsCover },
    documents: { count: documents },
    albums: { count: albums },
    people: { count: people },
    places: { count: places.length },
  });
});
