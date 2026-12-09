import "server-only";
import type { Prisma } from "@/generated/prisma/client";

/** Filename patterns phones and desktops use for screenshots and screen recordings. */
export const SCREENSHOT_PATTERNS = [
  "screenshot",
  "screen shot",
  "screen_shot",
  "screen recording",
  "screen_recording",
  "screenrecord",
  "screen-record",
  "screencast",
  "scrnli",
  "capture d",
];

export const MEDIA: Prisma.FileWhereInput = {
  OR: [{ mimeType: { startsWith: "image/" } }, { mimeType: { startsWith: "video/" } }],
};

export const DOCUMENTS: Prisma.FileWhereInput = {
  NOT: [
    { mimeType: { startsWith: "image/" } },
    { mimeType: { startsWith: "video/" } },
    { mimeType: { startsWith: "audio/" } },
  ],
};

export const SCREENSHOTS: Prisma.FileWhereInput = {
  AND: [MEDIA, { OR: SCREENSHOT_PATTERNS.map((p) => ({ name: { contains: p, mode: "insensitive" as const } })) }],
};

/** Files not in the Bin. Every listing includes this. */
export const ALIVE = { deletedAt: null } as const;

export type ListFilter = {
  kind?: "media" | "documents" | "all";
  videos?: boolean;
  archived?: "exclude" | "only"; // Photos hides archived items; the Archive tab shows only them
  starred?: boolean;
  screenshots?: boolean;
  albumId?: string;
  personId?: string;
  country?: string;
  city?: string;
  before?: Date;
  sort?: "taken" | "added";
};

/** Where clause for the shared file listings. Vault (encrypted) files never appear. */
export function listWhere(userId: string, f: ListFilter): Prisma.FileWhereInput {
  const and: Prisma.FileWhereInput[] = [{ userId, encrypted: false, deletedAt: null }];
  if (f.kind === "documents") and.push(DOCUMENTS);
  else if (f.kind !== "all") and.push(MEDIA);
  if (f.videos) and.push({ mimeType: { startsWith: "video/" } });
  if (f.archived === "exclude") and.push({ archived: false });
  if (f.archived === "only") and.push({ archived: true });
  if (f.starred) and.push({ starred: true });
  if (f.screenshots) and.push(SCREENSHOTS);
  if (f.albumId) and.push({ albumItems: { some: { albumId: f.albumId } } });
  if (f.personId) and.push({ faces: { some: { personId: f.personId } } });
  if (f.country) and.push({ country: f.country, ...(f.city ? { city: f.city } : {}) });
  if (f.before) and.push(f.sort === "added" ? { createdAt: { lt: f.before } } : { takenAt: { lt: f.before } });
  return { AND: and };
}

export const CHUNKS = { chunks: { orderBy: { index: "asc" as const }, select: { index: true, messageId: true, size: true } } };

/** Days a file stays in the Bin before it is deleted for good. */
export const BIN_DAYS = 30;
