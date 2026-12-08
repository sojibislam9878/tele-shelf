"use client";

import bigInt from "big-integer";
import { Api, type TelegramClient } from "telegram";

export const STORAGE_CHANNEL_TITLE = "Tele-Shelf Storage";
const STORAGE_CHANNEL_ABOUT = "Private storage for Tele-Shelf. Do not delete this channel or its messages.";

export type StorageChannel = { id: string; accessHash: string };

export function storagePeer(ch: StorageChannel) {
  return new Api.InputPeerChannel({ channelId: bigInt(ch.id), accessHash: bigInt(ch.accessHash) });
}

/**
 * Finds the user's existing storage channel (one they created with our title)
 * or creates a new private one.
 */
export async function findOrCreateStorageChannel(client: TelegramClient): Promise<StorageChannel> {
  for await (const dialog of client.iterDialogs({})) {
    const e = dialog.entity;
    if (e instanceof Api.Channel && e.creator && e.title === STORAGE_CHANNEL_TITLE && e.accessHash) {
      return { id: e.id.toString(), accessHash: e.accessHash.toString() };
    }
  }

  const res = await client.invoke(
    new Api.channels.CreateChannel({ title: STORAGE_CHANNEL_TITLE, about: STORAGE_CHANNEL_ABOUT, broadcast: true }),
  );
  const chat = "chats" in res ? res.chats.find((c): c is Api.Channel => c instanceof Api.Channel) : undefined;
  if (!chat?.accessHash) throw new Error("Telegram did not return the new storage channel");
  return { id: chat.id.toString(), accessHash: chat.accessHash.toString() };
}
