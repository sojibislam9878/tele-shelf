import { prisma } from "@/lib/db/prisma";
import { CHUNKS, listWhere, type ListFilter } from "@/lib/db/media";
import { handle, HttpError, json, requireSession } from "@/lib/api/server";

const PAGE = 120;

/**
 * GET /api/gallery: the shared file listing behind Photos, Updates,
 * Favourites, Screenshots, Documents, albums, people and places.
 *   kind=media|documents|all   starred=1   screenshots=1
 *   album=<id>  person=<id>  country=<name>&city=<name>
 *   sort=taken|added  before=<ISO>  cursor=<fileId>
 */
export const GET = handle(async (req: Request) => {
  const s = await requireSession();
  const p = new URL(req.url).searchParams;
  const before = p.get("before") ? new Date(p.get("before")!) : undefined;
  if (before && Number.isNaN(before.getTime())) throw new HttpError(400, "bad_request", "Invalid date");
  const kind = p.get("kind");
  const filter: ListFilter = {
    kind: kind === "documents" || kind === "all" ? kind : "media",
    starred: p.get("starred") === "1",
    videos: p.get("videos") === "1",
    archived: p.get("archived") === "exclude" || p.get("archived") === "only" ? (p.get("archived") as "exclude" | "only") : undefined,
    screenshots: p.get("screenshots") === "1",
    albumId: p.get("album") ?? undefined,
    personId: p.get("person") ?? undefined,
    country: p.get("country") ?? undefined,
    city: p.get("city") ?? undefined,
    sort: p.get("sort") === "added" ? "added" : "taken",
    before,
  };
  if (filter.albumId) {
    const album = await prisma.album.findFirst({ where: { id: filter.albumId, userId: s.sub }, select: { id: true } });
    if (!album) throw new HttpError(404, "not_found", "Album not found");
  }
  const cursor = p.get("cursor");

  const files = await prisma.file.findMany({
    where: listWhere(s.sub, filter),
    orderBy: filter.sort === "added" ? [{ createdAt: "desc" }, { id: "desc" }] : [{ takenAt: "desc" }, { id: "desc" }],
    take: PAGE + 1,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    include: CHUNKS,
  });

  const hasMore = files.length > PAGE;
  const page = hasMore ? files.slice(0, PAGE) : files;
  return json({ files: page, nextCursor: hasMore ? page[page.length - 1].id : null });
});
