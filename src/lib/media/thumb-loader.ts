"use client";

// Loads thumbnails: memory cache → IndexedDB → Telegram (batched).
// Vault thumbnails are cached ENCRYPTED on disk and decrypted in memory only.
import type { Api } from "telegram";
import { thumbGet, thumbSet } from "@/lib/storage/idb";
import { getAuthorizedClient } from "@/lib/telegram/client";
import { downloadSmallFiles } from "@/lib/telegram/download";

const urlCache = new Map<string, string>(); // fileId -> object URL (plaintext image)
const pending = new Map<string, Promise<string | null>>();
const vaultIds = new Set<string>(); // urlCache entries holding decrypted vault images

type Waiter = { msgId: number; resolve: (b: Blob | null) => void };
let batch: Waiter[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;
let peerRef: Api.TypeInputPeer | null = null;

export function setThumbPeer(peer: Api.TypeInputPeer | null) {
  peerRef = peer;
}

async function flush() {
  timer = null;
  const items = batch;
  batch = [];
  if (!items.length) return;
  try {
    if (!peerRef) throw new Error("no peer");
    const client = await getAuthorizedClient();
    const blobs = await downloadSmallFiles(client, peerRef, items.map((i) => i.msgId), "application/octet-stream");
    for (const i of items) i.resolve(blobs.get(i.msgId) ?? null);
  } catch {
    for (const i of items) i.resolve(null);
  }
}

function fetchFromTelegram(msgId: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    batch.push({ msgId, resolve });
    if (batch.length >= 50) void flush();
    else timer ??= setTimeout(flush, 40);
  });
}

/**
 * Object URL for a file's thumbnail, or null if it has none / failed.
 * `decrypt` is given for vault files.
 */
export function loadThumbnail(
  fileId: string,
  thumbMsgId: number | null,
  decrypt?: (stored: Blob) => Promise<Blob>,
): Promise<string | null> {
  const cached = urlCache.get(fileId);
  if (cached) return Promise.resolve(cached);
  if (!thumbMsgId) return Promise.resolve(null);
  const inFlight = pending.get(fileId);
  if (inFlight) return inFlight;

  const p = (async () => {
    let stored: Blob | null | undefined = await thumbGet(fileId);
    if (!stored) {
      stored = await fetchFromTelegram(thumbMsgId);
      if (stored) await thumbSet(fileId, stored);
    }
    if (!stored) return null;
    const image = decrypt ? await decrypt(stored).catch(() => null) : new Blob([stored], { type: "image/webp" });
    if (!image) return null;
    const url = URL.createObjectURL(image);
    urlCache.set(fileId, url);
    if (decrypt) vaultIds.add(fileId);
    return url;
  })().finally(() => pending.delete(fileId));

  pending.set(fileId, p);
  return p;
}

/**
 * Puts a freshly generated thumbnail into the caches.
 * `stored` is what goes to disk (encrypted for vault files), `image` the viewable one.
 */
export async function primeThumbnail(fileId: string, stored: Blob, image: Blob = stored) {
  await thumbSet(fileId, stored);
  const old = urlCache.get(fileId);
  if (old) URL.revokeObjectURL(old);
  urlCache.set(fileId, URL.createObjectURL(image));
  if (image !== stored) vaultIds.add(fileId);
}

/** Drops in-memory decrypted vault thumbnails (called on lock). */
export function forgetVaultThumbnails() {
  for (const id of vaultIds) {
    const u = urlCache.get(id);
    if (u) URL.revokeObjectURL(u);
    urlCache.delete(id);
  }
  vaultIds.clear();
}
