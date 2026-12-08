"use client";

// Loads thumbnails: memory cache → IndexedDB → Telegram (batched).
import type { Api } from "telegram";
import { thumbGet, thumbSet } from "@/lib/storage/idb";
import { getAuthorizedClient } from "@/lib/telegram/client";
import { downloadSmallFiles } from "@/lib/telegram/download";

const urlCache = new Map<string, string>(); // fileId -> object URL
const pending = new Map<string, Promise<string | null>>();

type Waiter = { fileId: string; msgId: number; resolve: (b: Blob | null) => void };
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
    const blobs = await downloadSmallFiles(client, peerRef, items.map((i) => i.msgId), "image/webp");
    for (const i of items) i.resolve(blobs.get(i.msgId) ?? null);
  } catch {
    for (const i of items) i.resolve(null);
  }
}

function fetchFromTelegram(fileId: string, msgId: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    batch.push({ fileId, msgId, resolve });
    if (batch.length >= 50) void flush();
    else timer ??= setTimeout(flush, 40);
  });
}

/** Object URL for a file's thumbnail, or null if it has none / failed. */
export function loadThumbnail(fileId: string, thumbMsgId: number | null): Promise<string | null> {
  const cached = urlCache.get(fileId);
  if (cached) return Promise.resolve(cached);
  if (!thumbMsgId) return Promise.resolve(null);
  const inFlight = pending.get(fileId);
  if (inFlight) return inFlight;

  const p = (async () => {
    let blob: Blob | null | undefined = await thumbGet(fileId);
    if (!blob) {
      blob = await fetchFromTelegram(fileId, thumbMsgId);
      if (blob) await thumbSet(fileId, blob);
    }
    if (!blob) return null;
    const url = URL.createObjectURL(blob);
    urlCache.set(fileId, url);
    return url;
  })().finally(() => pending.delete(fileId));

  pending.set(fileId, p);
  return p;
}

/** Puts a freshly generated thumbnail straight into the caches. */
export async function primeThumbnail(fileId: string, blob: Blob) {
  await thumbSet(fileId, blob);
  const old = urlCache.get(fileId);
  if (old) URL.revokeObjectURL(old);
  urlCache.set(fileId, URL.createObjectURL(blob));
}
