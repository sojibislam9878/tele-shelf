import "server-only";
import { prisma } from "./prisma";
import { HttpError } from "@/lib/api/server";

export async function assertFolderOwned(userId: string, folderId: string | null | undefined) {
  if (!folderId) return null;
  const folder = await prisma.folder.findFirst({ where: { id: folderId, userId } });
  if (!folder) throw new HttpError(404, "folder_not_found");
  return folder;
}

/** Like assertFolderOwned, but also requires the folder to be in the given space (Files vs Vault). */
export async function assertFolderInSpace(userId: string, folderId: string | null | undefined, vault: boolean) {
  const folder = await assertFolderOwned(userId, folderId);
  if (folder && folder.isVault !== vault) throw new HttpError(400, "wrong_space", "Files can't move between the Vault and normal Files.");
  return folder;
}

export function spaceFromUrl(req: Request): boolean {
  return new URL(req.url).searchParams.get("space") === "vault";
}

/** All folder ids in the subtree rooted at folderId (inclusive). */
export async function folderSubtreeIds(userId: string, folderId: string): Promise<string[]> {
  const ids = [folderId];
  let frontier = [folderId];
  while (frontier.length) {
    const children = await prisma.folder.findMany({
      where: { userId, parentId: { in: frontier } },
      select: { id: true },
    });
    frontier = children.map((c) => c.id);
    ids.push(...frontier);
  }
  return ids;
}

export async function breadcrumbs(userId: string, folderId: string | null) {
  const trail: { id: string; name: string }[] = [];
  let id = folderId;
  for (let depth = 0; id && depth < 64; depth++) {
    const f = await prisma.folder.findFirst({ where: { id, userId }, select: { id: true, name: true, parentId: true } });
    if (!f) break;
    trail.unshift({ id: f.id, name: f.name });
    id = f.parentId;
  }
  return trail;
}

/** Telegram message ids (chunks + thumbnails) belonging to the given files. */
export async function messageIdsForFiles(fileIds: string[]): Promise<number[]> {
  if (!fileIds.length) return [];
  const [chunks, thumbs] = await Promise.all([
    prisma.chunk.findMany({ where: { fileId: { in: fileIds } }, select: { messageId: true } }),
    prisma.file.findMany({ where: { id: { in: fileIds }, thumbMsgId: { not: null } }, select: { thumbMsgId: true } }),
  ]);
  return [...chunks.map((c) => c.messageId), ...thumbs.map((t) => t.thumbMsgId!)];
}
