"use client";

// Generates thumbnails for files uploaded before Phase 1.5 (or whose
// thumbnail failed). Runs one file at a time in the background.
import type { Api } from "telegram";
import { api } from "@/lib/api/client";
import { getAuthorizedClient } from "@/lib/telegram/client";
import { fileToBlob } from "@/lib/telegram/download";
import { uploadThumbnail } from "@/lib/telegram/upload";
import { makeThumbnail } from "./thumbnail";
import { exifTakenAt } from "./exif";
import { primeThumbnail } from "./thumb-loader";
import type { FileDTO } from "@/types";

// The whole original is downloaded to make a thumbnail, so cap the size.
const MAX_IMAGE = 40 * 1024 * 1024;
const MAX_VIDEO = 150 * 1024 * 1024;

export type BackfillResult = { thumbMsgId: number; width: number; height: number };

let peerRef: Api.TypeInputPeer | null = null;
const queue: { file: FileDTO; resolve: (r: BackfillResult | null) => void }[] = [];
const requested = new Map<string, Promise<BackfillResult | null>>();
const failed = new Set<string>(); // don't retry within this page load
let running = false;

export function setBackfillPeer(peer: Api.TypeInputPeer | null) {
  peerRef = peer;
}

export function canBackfill(file: FileDTO) {
  const size = Number(file.size);
  // Vault files get thumbnails at upload time; backfill would need the vault unlocked.
  if (file.encrypted || file.thumbMsgId || failed.has(file.id)) return false;
  if (file.mimeType.startsWith("image/")) return size <= MAX_IMAGE;
  if (file.mimeType.startsWith("video/")) return size <= MAX_VIDEO;
  return false;
}

async function processOne(file: FileDTO): Promise<BackfillResult | null> {
  if (!peerRef) return null;
  const client = await getAuthorizedClient();
  const blob = await fileToBlob(client, peerRef, file.chunks, file.mimeType);
  const thumb = await makeThumbnail(blob, file.mimeType);
  if (!thumb) return null;
  const exif = await exifTakenAt(blob, file.mimeType);
  const thumbMsgId = await uploadThumbnail(client, peerRef, thumb.blob, {
    name: `${file.sha256.slice(0, 16)}.thumb.webp`,
    caption: `#teleshelf-thumb v1 ${JSON.stringify({ h: file.sha256 })}`,
  });
  await api.updateFile(file.id, {
    thumbMsgId,
    width: thumb.width,
    height: thumb.height,
    ...(exif ? { takenAt: exif.toISOString() } : {}),
  });
  await primeThumbnail(file.id, thumb.blob);
  return { thumbMsgId, width: thumb.width, height: thumb.height };
}

async function run() {
  if (running) return;
  running = true;
  try {
    while (queue.length) {
      const { file, resolve } = queue.shift()!;
      try {
        const r = await processOne(file);
        if (!r) failed.add(file.id);
        resolve(r);
      } catch (e) {
        console.warn("[thumb-backfill] failed:", file.name, e);
        failed.add(file.id);
        resolve(null);
      }
    }
  } finally {
    running = false;
  }
}

/** Queues a thumbnail backfill; resolves when done (null if not possible). */
export function requestBackfill(file: FileDTO): Promise<BackfillResult | null> {
  const existing = requested.get(file.id);
  if (existing) return existing;
  if (!canBackfill(file)) return Promise.resolve(null);
  const p = new Promise<BackfillResult | null>((resolve) => queue.push({ file, resolve }));
  requested.set(file.id, p);
  void run();
  return p;
}
