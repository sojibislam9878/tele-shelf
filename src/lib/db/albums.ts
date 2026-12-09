import "server-only";
import { prisma } from "./prisma";
import { HttpError } from "@/lib/api/server";

/** Only the owner's non-vault files can go into albums. */
export async function assertFilesOwned(userId: string, fileIds: string[]) {
  if (!fileIds.length) return;
  const n = await prisma.file.count({ where: { id: { in: fileIds }, userId, encrypted: false } });
  if (n !== new Set(fileIds).size) throw new HttpError(404, "not_found", "Some files were not found");
}

export async function assertAlbumOwned(userId: string, albumId: string) {
  const album = await prisma.album.findFirst({ where: { id: albumId, userId } });
  if (!album) throw new HttpError(404, "not_found", "Album not found");
  return album;
}
