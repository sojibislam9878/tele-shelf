"use client";

// Upload queue (FR-F3). Files are processed one at a time; each file's parts
// upload in parallel. The queue lives in memory: closing the tab mid-upload
// loses it, so we warn before unload while uploads are active.
// Vault uploads are encrypted in the browser (docs/encryption.md).
import { create } from "zustand";
import type { Api } from "telegram";
import { api, ApiError, type Space } from "@/lib/api/client";
import { getAuthorizedClient } from "@/lib/telegram/client";
import { deleteChannelMessages, encryptedSource, plainSource, uploadThumbnail, uploadToChannel } from "@/lib/telegram/upload";
import { sha256File } from "@/lib/media/hash";
import { canThumbnail, makeThumbnail } from "@/lib/media/thumbnail";
import { readExif } from "@/lib/media/exif";
import { placeFor } from "@/lib/media/places";
import { primeThumbnail } from "@/lib/media/thumb-loader";
import { scanUploadedPhoto } from "@/lib/media/face-scan";
import { encryptBlob, encryptCaption, encryptName, newFileKey, vaultDedupeId, decryptName } from "@/lib/crypto/file-crypto";
import { touchVault, vaultKeys } from "@/stores/vault";

export type UploadStatus = "queued" | "hashing" | "uploading" | "saving" | "done" | "duplicate" | "error" | "cancelled";

export type UploadItem = {
  id: string;
  file: File;
  space: Space;
  folderId: string | null; // folder the upload was started in
  relativeDir: string[]; // sub-folders to create below folderId (folder uploads)
  tag?: string; // set by automatic backup to track which local file this is
  status: UploadStatus;
  progress: number; // 0..1 of the current phase
  bytesPerSec?: number;
  error?: string;
};

export type NewUpload = { file: File; relativeDir?: string[]; tag?: string };

type UploadState = {
  items: UploadItem[];
  add: (files: NewUpload[], folderId: string | null, space?: Space) => void;
  cancel: (id: string) => void;
  retry: (id: string) => void;
  clearFinished: () => void;
};

type RunnerContext = { peer: Api.TypeInputPeer; onSaved: (space: Space, folderId: string | null) => void };
let ctx: RunnerContext | null = null;
let running = false;
const controllers = new Map<string, AbortController>();
const folderPathCache = new Map<string, string>(); // `${space}:${base}/${path}` -> folderId

const ACTIVE: UploadStatus[] = ["queued", "hashing", "uploading", "saving"];

/** Called by the app shell once the storage channel is known. */
export function setUploadContext(c: RunnerContext | null) {
  ctx = c;
  if (c) void runQueue();
}

export const useUploads = create<UploadState>((set) => ({
  items: [],
  add: (files, folderId, space = "files") => {
    set((s) => ({
      items: [
        ...s.items,
        ...files.map(({ file, relativeDir = [], tag }) => ({
          id: crypto.randomUUID(),
          file,
          tag,
          space,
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
    if (useUploads.getState().items.some((i) => ACTIVE.includes(i.status))) e.preventDefault();
  });
}

function patch(id: string, p: Partial<UploadItem>) {
  useUploads.setState((s) => ({ items: s.items.map((i) => (i.id === id ? { ...i, ...p } : i)) }));
}

/** Vault folder names are encrypted (random IVs), so path lookup happens client-side. */
async function ensureVaultPath(parentId: string | null, path: string[]): Promise<string> {
  const keys = vaultKeys();
  const { folders } = await api.allFolders("vault");
  const named = await Promise.all(folders.map(async (f) => ({ ...f, plain: await decryptName(keys, f.name) })));
  let current = parentId;
  for (const name of path) {
    const hit = named.find((f) => f.parentId === current && f.plain === name);
    current = hit ? hit.id : (await api.createFolder(await encryptName(keys, name), current, "vault")).folder.id;
  }
  return current!;
}

async function resolveFolder(item: UploadItem): Promise<string | null> {
  if (!item.relativeDir.length) return item.folderId;
  const key = `${item.space}:${item.folderId ?? ""}/${item.relativeDir.join("/")}`;
  const cached = folderPathCache.get(key);
  if (cached) return cached;
  const folderId =
    item.space === "vault"
      ? await ensureVaultPath(item.folderId, item.relativeDir)
      : (await api.ensureFolderPath(item.folderId, item.relativeDir)).folderId;
  folderPathCache.set(key, folderId);
  return folderId;
}

async function processItem(item: UploadItem, c: RunnerContext) {
  const controller = new AbortController();
  controllers.set(item.id, controller);
  const { signal } = controller;
  const uploaded: number[] = []; // message ids to clean up on failure
  const vault = item.space === "vault";

  try {
    const keys = vault ? vaultKeys() : null; // throws VAULT_LOCKED

    patch(item.id, { status: "hashing", progress: 0 });
    const contentHash = await sha256File(item.file, (p) => patch(item.id, { progress: p }));
    const dedupeId = keys ? await vaultDedupeId(keys, contentHash) : contentHash;
    signal.throwIfAborted();

    const existing = await api.checkFile(dedupeId);
    if (existing.inBin && existing.file) {
      // Uploading something that's in the Bin brings it back, into this folder.
      await api.restoreFromBin([existing.file.id], await resolveFolder(item));
      patch(item.id, { status: "done", progress: 1, error: undefined });
      c.onSaved(item.space, item.folderId);
      return;
    }
    if (existing.exists) {
      patch(item.id, { status: "duplicate", progress: 1 });
      return;
    }

    const folderId = await resolveFolder(item);
    const mime = item.file.type;
    const [thumb, exif] = await Promise.all([
      canThumbnail(mime) ? makeThumbnail(item.file, mime) : Promise.resolve(null),
      vault ? Promise.resolve(null) : readExif(item.file, mime), // vault: don't reveal capture dates or places
    ]);
    const takenAt = vault ? null : (exif?.takenAt ?? (item.file.lastModified ? new Date(item.file.lastModified) : null));
    const location =
      exif?.latitude != null && exif.longitude != null
        ? { latitude: exif.latitude, longitude: exif.longitude, ...(await placeFor(exif.latitude, exif.longitude)) }
        : null;

    // Vault: per-file key, random Telegram-visible names, encrypted captions.
    const enc = keys ? await newFileKey(keys) : null;
    const opaqueName = crypto.randomUUID();
    const source = enc ? encryptedSource(item.file, enc.fc) : plainSource(item.file);

    const client = await getAuthorizedClient();
    patch(item.id, { status: "uploading", progress: 0 });
    let sent = 0;
    const t0 = performance.now();
    const chunks = await uploadToChannel(client, c.peer, source, {
      name: (i, n) => {
        const base = enc ? `${opaqueName}.bin` : item.file.name;
        return n > 1 ? `${base}.part${i + 1}of${n}` : base;
      },
      mimeType: enc ? "application/octet-stream" : mime,
      caption: (i, n) => {
        // Recovery header so the file tree can be rebuilt from Telegram (§4).
        const meta = { n: item.file.name.slice(0, 200), s: item.file.size, m: mime, h: dedupeId, i, c: n, f: folderId };
        return keys ? encryptCaption(keys, meta) : `#teleshelf v1 ${JSON.stringify(meta)}`;
      },
      onBytes: (n) => {
        sent += n;
        if (vault) touchVault(); // don't auto-lock during a long upload
        const secs = (performance.now() - t0) / 1000;
        patch(item.id, { progress: sent / source.totalBytes, bytesPerSec: secs > 0 ? sent / secs : undefined });
      },
      signal,
    });
    uploaded.push(...chunks.map((ch) => ch.messageId));

    // Thumbnail failure is not fatal (normal files get backfilled later).
    let thumbMsgId: number | null = null;
    let storedThumb: Blob | null = null;
    if (thumb) {
      try {
        storedThumb = enc ? await encryptBlob(enc.fc.key, thumb.blob) : thumb.blob;
        thumbMsgId = await uploadThumbnail(client, c.peer, storedThumb, {
          name: enc ? `${opaqueName}.t.bin` : `${dedupeId.slice(0, 16)}.thumb.webp`,
          caption: enc ? "#teleshelf-thumb v1e" : `#teleshelf-thumb v1 ${JSON.stringify({ h: dedupeId })}`,
          signal,
        });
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
        name: keys ? await encryptName(keys, item.file.name) : item.file.name,
        mimeType: mime,
        size: String(item.file.size),
        sha256: dedupeId,
        takenAt: takenAt?.toISOString() ?? null,
        width: vault ? null : (thumb?.width ?? null),
        height: vault ? null : (thumb?.height ?? null),
        thumbMsgId,
        ...(location ?? {}),
        ...(enc ? { encrypted: true, wrappedKey: enc.wrappedKey, encNonce: enc.encNonce } : {}),
        chunks: chunks.map((ch) => ({ index: ch.index, messageId: ch.messageId, size: String(ch.size) })),
      });
      if (thumb && storedThumb && thumbMsgId) await primeThumbnail(file.id, storedThumb, thumb.blob);
      // Faces from the full photo while it's still here (the later scan would only have the thumbnail).
      if (!vault && mime.startsWith("image/")) scanUploadedPhoto(file.id, item.file);
    } catch (e) {
      if (e instanceof ApiError && e.code === "duplicate") {
        await deleteChannelMessages(client, c.peer, uploaded).catch(() => {});
        patch(item.id, { status: "duplicate", progress: 1 });
        return;
      }
      throw e;
    }

    patch(item.id, { status: "done", progress: 1 });
    c.onSaved(item.space, folderId);
    if (folderId !== item.folderId) c.onSaved(item.space, item.folderId); // new sub-folders appeared
  } catch (e) {
    // Remove anything already uploaded for this file so nothing is orphaned.
    if (uploaded.length) {
      void getAuthorizedClient()
        .then((client) => deleteChannelMessages(client, c.peer, uploaded))
        .catch(() => {});
    }
    if (signal.aborted) patch(item.id, { status: "cancelled" });
    else {
      const message = (e as Error).message === "VAULT_LOCKED" ? "Locked Folder is locked. Unlock it, then retry." : (e as Error).message;
      console.error("[upload] failed:", item.file.name, e);
      patch(item.id, { status: "error", error: message });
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
