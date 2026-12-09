"use client";

import type { Api } from "telegram";
import { api } from "@/lib/api/client";
import { getAuthorizedClient } from "@/lib/telegram/client";
import { deleteChannelMessages } from "@/lib/telegram/upload";

/**
 * Deletes files and folders: database rows first, then their Telegram
 * messages in one batch. Returns how many items failed.
 */
export async function deleteItems(peer: Api.TypeInputPeer, items: { fileIds?: string[]; folderIds?: string[] }) {
  const messageIds: number[] = [];
  let failed = 0;
  const run = async (fn: () => Promise<{ messageIds: number[] }>) => {
    try {
      messageIds.push(...(await fn()).messageIds);
    } catch (e) {
      failed++;
      console.error("[delete]", e);
    }
  };
  for (const id of items.folderIds ?? []) await run(() => api.deleteFolder(id));
  for (const id of items.fileIds ?? []) await run(() => api.deleteFile(id));
  if (messageIds.length) await deleteChannelMessages(await getAuthorizedClient(), peer, messageIds);
  return failed;
}

export function plural(n: number, word: string) {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}
