"use client";

// Upload queue (FR-F3). Files are processed one at a time; each file's parts
// upload in parallel. The queue lives in memory: closing the tab mid-upload
// loses it, so we warn before unload while uploads are active.
import { create } from "zustand";
import type { Api } from "telegram";
import { api, ApiError } from "@/lib/api/client";
import { getAuthorizedClient } from "@/lib/telegram/client";
import { deleteChannelMessages, uploadFileToChannel, uploadThumbnail } from "@/lib/telegram/upload";
import { sha256File } from "@/lib/media/hash";
import { canThumbnail, makeThumbnail } from "@/lib/media/thumbnail";
import { exifTakenAt } from "@/lib/media/exif";
import { primeThumbnail } from "@/lib/media/thumb-loader";

export type UploadStatus = "queued" | "hashing" | "uploading" | "saving" | "done" | "duplicate" | "error" | "cancelled";

export type UploadItem = {
  id: string;
  file: File;
  folderId: string | null; // folder the upload was started in
  relativeDir: string[]; // sub-folders to create below folderId (folder uploads)
  status: UploadStatus;
  progress: number; // 0..1 of the current phase
  bytesPerSec?: number;
  error?: string;
};

export type NewUpload = { file: File; relativeDir?: string[] };

type UploadState = {
  items: UploadItem[];
  add: (files: NewUpload[], folderId: string | null) => void;
  cancel: (id: string) => void;
  retry: (id: string) => void;
  clearFinished: () => void;
};

type RunnerContext = { peer: Api.TypeInputPeer; onSaved: (folderId: string | null) => void };
let ctx: RunnerContext | null = null;
let running = false;
const controllers = new Map<string, AbortController>();
const folderPathCache = new Map<string, string>(); // `${base}/${path}` -> folderId

const ACTIVE: UploadStatus[] = ["queued", "hashing", "uploading", "saving"];

/** Called by the app shell once the storage channel is known. */
export function setUploadContext(c: RunnerContext | null) {
  ctx = c;
  if (c) void runQueue();
}

export const useUploads = create<UploadState>((set) => ({
  items: [],
  add: (files, folderId) => {
    set((s) => ({
      items: [
        ...s.items,
        ...files.map(({ file, relativeDir = [] }) => ({
          id: crypto.randomUUID(),
          file,
          folderId,
          relativeDir,
          status: "queued" as const,
          progress: 0,
        })),
      ],
    }));
    void runQueue();
  },
  cancel: (id) => {
    controllers.get(id)?.abort();
    patch(id, { status: "cancelled" });
  },
  retry: (id) => {
    patch(id, { status: "queued", progress: 0, error: undefined });
    void runQueue();
  },
  clearFinished: () => set((s) => ({ items: s.items.filter((i) => ACTIVE.includes(i.status) || i.status === "error") })),
}));

// Warn before closing the tab while uploads are running.
if (typeof window !== "undefined") {
  window.addEventListener("beforeunload", (e) => {
    if (useUploads.getState().items.some((i) => ACTIVE.includes(i.status))) {
      e.preventDefault();
    }
  });
}

function patch(id: string, p: Partial<UploadItem>) {
  useUploads.setState((s) => ({ items: s.items.map((i) => (i.id === id ? { ...i, ...p } : i)) }));
}

async function resolveFolder(item: UploadItem): Promise<string | null> {
  if (!item.relativeDir.length) return item.folderId;
  const key = `${item.folderId ?? ""}/${item.relativeDir.join("/")}`;
  const cached = folderPathCache.get(key);
  if (cached) return cached;
  const { folderId } = await api.ensureFolderPath(item.folderId, item.relativeDir);
  folderPathCache.set(key, folderId);
  return folderId;
}

function caption(item: UploadItem, folderId: string | null, sha256: string, index: number, count: number) {
  // Recovery header so the file tree can be rebuilt from Telegram (§4).
  // TODO(phase 2): encrypt this payload.
  const meta = { n: item.file.name.slice(0, 200), s: item.file.size, m: item.file.type, h: sha256, i: index, c: count, f: folderId };
  return `#teleshelf v1 ${JSON.stringify(meta)}`;
}

async function processItem(item: UploadItem, c: RunnerContext) {
  const controller = new AbortController();
  controllers.set(item.id, controller);
  const { signal } = controller;
  const uploaded: number[] = []; // message ids to clean up on failure

  try {
    patch(item.id, { status: "hashing", progress: 0 });
    const sha256 = await sha256File(item.file, (p) => patch(item.id, { progress: p }));
    signal.throwIfAborted();

    if ((await api.checkFile(sha256)).exists) {
      patch(item.id, { status: "duplicate", progress: 1 });
      return;
    }

    const folderId = await resolveFolder(item);
    const mime = item.file.type;
    const [thumb, exifDate] = await Promise.all([
      canThumbnail(mime) ? makeThumbnail(item.file, mime) : Promise.resolve(null),
      exifTakenAt(item.file, mime),
    ]);
    const takenAt = exifDate ?? (item.file.lastModified ? new Date(item.file.lastModified) : null);

    const client = await getAuthorizedClient();
    patch(item.id, { status: "uploading", progress: 0 });
    let sent = 0;
    const t0 = performance.now();
    const chunks = await uploadFileToChannel(client, c.peer, item.file, {
      caption: (i, n) => caption(item, folderId, sha256, i, n),
      onBytes: (n) => {
        sent += n;
        const secs = (performance.now() - t0) / 1000;
        patch(item.id, { progress: sent / item.file.size, bytesPerSec: secs > 0 ? sent / secs : undefined });
      },
      signal,
    });
    uploaded.push(...chunks.map((ch) => ch.messageId));

    // Thumbnail failure is not fatal: the gallery will backfill it later.
    let thumbMsgId: number | null = null;
    if (thumb) {
      try {
        thumbMsgId = await uploadThumbnail(client, c.peer, thumb.blob, sha256, signal);
        uploaded.push(thumbMsgId);
      } catch (e) {
        if (signal.aborted) throw e;
        console.warn("[upload] thumbnail failed:", item.file.name, e);
      }
    }

    patch(item.id, { status: "saving" });
    try {
      const { file } = await api.createFile({
        folderId,
        name: item.file.name,
        mimeType: mime,
        size: String(item.file.size),
        sha256,
        takenAt: takenAt?.toISOString() ?? null,
        width: thumb?.width ?? null,
        height: thumb?.height ?? null,
        thumbMsgId,
        chunks: chunks.map((ch) => ({ index: ch.index, messageId: ch.messageId, size: String(ch.size) })),
      });
      if (thumb) await primeThumbnail(file.id, thumb.blob);
    } catch (e) {
      if (e instanceof ApiError && e.code === "duplicate") {
        await deleteChannelMessages(client, c.peer, uploaded).catch(() => {});
        patch(item.id, { status: "duplicate", progress: 1 });
        return;
      }
      throw e;
    }

    patch(item.id, { status: "done", progress: 1 });
    c.onSaved(folderId);
    if (folderId !== item.folderId) c.onSaved(item.folderId); // new sub-folders appeared
  } catch (e) {
    // Remove anything already uploaded for this file so nothing is orphaned.
    if (uploaded.length) {
      void getAuthorizedClient()
        .then((client) => deleteChannelMessages(client, c.peer, uploaded))
        .catch(() => {});
    }
    if (signal.aborted) patch(item.id, { status: "cancelled" });
    else {
      console.error("[upload] failed:", item.file.name, e);
      patch(item.id, { status: "error", error: (e as Error).message });
    }
  } finally {
    controllers.delete(item.id);
  }
}

async function runQueue() {
  if (running || !ctx) return;
  running = true;
  try {
    for (;;) {
      const next = useUploads.getState().items.find((i) => i.status === "queued");
      if (!next || !ctx) break;
      await processItem(next, ctx);
    }
  } finally {
    running = false;
  }
}
