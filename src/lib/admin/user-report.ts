import "server-only";
import { prisma } from "@/lib/db/prisma";
import { effectiveAccess, isOwner } from "@/lib/auth/access";

// Everything we know about one account, for the admin person page. Counts, sizes and dates
// only: never file names, folder names, album names or people's names from their library.

const DAY = 86_400_000;
const DAYS = 90;
const ONLINE_MS = 6 * 60 * 1000; // lastActiveAt is refreshed at most every 5 minutes

const zero = () => ({ count: 0, bytes: BigInt(0) });
const dayKey = (d: Date) => d.toISOString().slice(0, 10);

function kindOf(mime: string) {
  if (mime.startsWith("image/")) return "photos";
  if (mime.startsWith("video/")) return "videos";
  if (mime.startsWith("audio/")) return "audio";
  return "documents";
}

export async function userReport(id: string, viewerId: string) {
  const user = await prisma.user.findUnique({
    where: { id },
    select: {
      id: true,
      telegramId: true,
      firstName: true,
      username: true,
      role: true,
      status: true,
      accessUntil: true,
      lastActiveAt: true,
      storageChannel: true,
      vaultKeys: true,
      createdAt: true,
      updatedAt: true,
      invite: { select: { code: true, note: true, createdAt: true, expiresAt: true } },
    },
  });
  if (!user) return null;

  const today = new Date(new Date().toISOString().slice(0, 10) + "T00:00:00Z");
  const since = new Date(today.getTime() - (DAYS - 1) * DAY);
  const live = { userId: id, deletedAt: null };

  const [
    byMime,
    vault,
    bin,
    archived,
    starred,
    before,
    daily,
    span,
    taken,
    activeDays,
    largest,
    chunks,
    splitFiles,
    thumbs,
    folders,
    albums,
    albumItems,
    people,
    namedPeople,
    hiddenPeople,
    faces,
    withLocation,
    countries,
    cities,
    scanned,
    events,
  ] = await Promise.all([
    prisma.file.groupBy({ by: ["mimeType"], where: { ...live, encrypted: false }, _count: { _all: true }, _sum: { size: true } }),
    prisma.file.aggregate({ where: { ...live, encrypted: true }, _count: { _all: true }, _sum: { size: true } }),
    prisma.file.aggregate({ where: { userId: id, deletedAt: { not: null } }, _count: { _all: true }, _sum: { size: true } }),
    prisma.file.count({ where: { ...live, archived: true } }),
    prisma.file.count({ where: { ...live, starred: true } }),
    prisma.file.aggregate({ where: { ...live, createdAt: { lt: since } }, _sum: { size: true } }),
    prisma.$queryRaw<{ day: Date; n: number; bytes: bigint }[]>`
      select date_trunc('day', "createdAt" at time zone 'UTC') as day, count(*)::int as n, coalesce(sum(size), 0)::bigint as bytes
      from "File" where "userId" = ${id} and "createdAt" >= ${since} and "deletedAt" is null
      group by 1 order by 1`,
    prisma.file.aggregate({ where: { userId: id }, _min: { createdAt: true }, _max: { createdAt: true } }),
    prisma.file.aggregate({ where: { ...live, takenAt: { not: null } }, _min: { takenAt: true }, _max: { takenAt: true } }),
    prisma.$queryRaw<{ n: number }[]>`
      select count(distinct date_trunc('day', "createdAt" at time zone 'UTC'))::int as n from "File" where "userId" = ${id}`,
    prisma.file.aggregate({ where: live, _max: { size: true }, _avg: { size: true } }),
    prisma.chunk.count({ where: { file: live } }),
    prisma.$queryRaw<{ n: number }[]>`
      select count(*)::int as n from (
        select c."fileId" from "Chunk" c join "File" f on f.id = c."fileId"
        where f."userId" = ${id} and f."deletedAt" is null group by c."fileId" having count(*) > 1) s`,
    prisma.file.count({ where: { ...live, thumbMsgId: { not: null } } }),
    prisma.folder.groupBy({ by: ["isVault"], where: { userId: id }, _count: { _all: true } }),
    prisma.album.count({ where: { userId: id } }),
    prisma.albumItem.count({ where: { album: { userId: id } } }),
    prisma.person.count({ where: { userId: id } }),
    prisma.person.count({ where: { userId: id, name: { not: null } } }),
    prisma.person.count({ where: { userId: id, hidden: true } }),
    prisma.face.count({ where: { userId: id } }),
    prisma.file.count({ where: { ...live, latitude: { not: null } } }),
    prisma.file.groupBy({
      by: ["country"],
      where: { ...live, country: { not: null } },
      _count: { _all: true },
      orderBy: { _count: { country: "desc" } },
    }),
    prisma.file.groupBy({ by: ["country", "city"], where: { ...live, city: { not: null } } }),
    prisma.file.groupBy({
      by: ["metaScanned", "facesScanned"],
      where: { ...live, encrypted: false, mimeType: { startsWith: "image/" } },
      _count: { _all: true },
    }),
    prisma.activity.findMany({
      where: { OR: [{ targetId: id }, { actorId: id }] },
      orderBy: { createdAt: "desc" },
      take: 50,
      select: { id: true, type: true, data: true, createdAt: true },
    }),
  ]);

  // Files by kind, plus the most common file types.
  const kinds = { photos: zero(), videos: zero(), audio: zero(), documents: zero() };
  let count = 0;
  let bytes = BigInt(0);
  for (const g of byMime) {
    const k = kinds[kindOf(g.mimeType)];
    const b = g._sum.size ?? BigInt(0);
    k.count += g._count._all;
    k.bytes += b;
    count += g._count._all;
    bytes += b;
  }
  const vaultCount = vault._count._all;
  const vaultBytes = vault._sum.size ?? BigInt(0);
  const types = byMime
    .map((g) => ({ mime: g.mimeType, count: g._count._all, bytes: g._sum.size ?? BigInt(0) }))
    .sort((a, b) => (b.bytes > a.bytes ? 1 : b.bytes < a.bytes ? -1 : 0))
    .slice(0, 8);

  // One row per day for the last DAYS days; storage is cumulative.
  const byDay = new Map(daily.map((r) => [dayKey(new Date(r.day)), r]));
  let running = before._sum.size ?? BigInt(0);
  const days = Array.from({ length: DAYS }, (_, i) => {
    const key = dayKey(new Date(since.getTime() + i * DAY));
    const r = byDay.get(key);
    running += r?.bytes ?? BigInt(0);
    return { day: key, uploads: r?.n ?? 0, uploadedBytes: r?.bytes ?? BigInt(0), storageBytes: running };
  });

  const images = scanned.reduce((n, g) => n + g._count._all, 0);
  const sum = (pick: (g: (typeof scanned)[number]) => boolean) => scanned.filter(pick).reduce((n, g) => n + g._count._all, 0);

  return {
    user: {
      id: user.id,
      telegramId: user.telegramId,
      firstName: user.firstName,
      username: user.username,
      role: user.role,
      status: user.status,
      access: effectiveAccess(user),
      accessUntil: user.accessUntil,
      lastActiveAt: user.lastActiveAt,
      online: !!user.lastActiveAt && Date.now() - user.lastActiveAt.getTime() < ONLINE_MS,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
      isOwner: isOwner(user.telegramId),
      isMe: user.id === viewerId,
      storageReady: user.storageChannel !== null,
      vaultSetUp: user.vaultKeys !== null,
      invite: user.invite,
    },
    storage: {
      count: count + vaultCount,
      bytes: bytes + vaultBytes,
      kinds,
      vault: { count: vaultCount, bytes: vaultBytes },
      bin: { count: bin._count._all, bytes: bin._sum.size ?? BigInt(0) },
      archived,
      starred,
      largestBytes: largest._max.size ?? BigInt(0),
      averageBytes: Math.round(Number(largest._avg.size ?? 0)),
      telegramMessages: chunks + thumbs,
      splitFiles: splitFiles[0]?.n ?? 0,
      types,
    },
    timeline: {
      firstUpload: span._min.createdAt,
      lastUpload: span._max.createdAt,
      oldestPhoto: taken._min.takenAt,
      newestPhoto: taken._max.takenAt,
      activeDays: activeDays[0]?.n ?? 0,
      days,
    },
    library: {
      folders: folders.find((f) => !f.isVault)?._count._all ?? 0,
      vaultFolders: folders.find((f) => f.isVault)?._count._all ?? 0,
      albums,
      albumItems,
      people,
      namedPeople,
      hiddenPeople,
      faces,
      withLocation,
      countries: countries.map((c) => ({ country: c.country!, count: c._count._all })),
      cities: cities.length,
    },
    processing: {
      images,
      metaScanned: sum((g) => g.metaScanned),
      facesScanned: sum((g) => g.facesScanned),
      thumbnails: thumbs,
    },
    activity: events,
  };
}
