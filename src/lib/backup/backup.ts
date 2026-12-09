"use client";

// Automatic folder backup (desktop Chrome/Edge). The browser keeps a handle to
// each folder you pick; while Tele-Shelf is open we look for new files and
// queue them in the normal upload queue under Files › Backup › <folder>.
// Phones can't do this from a web page (no folder access, no background work):
// that's the Android app's job.
import { create } from "zustand";
import { BACKUP_SEEN, BACKUP_SOURCES, idb } from "@/lib/storage/idb";
import { useUploads, type NewUpload } from "@/stores/uploads";

export const BACKUP_ROOT = "Backup";
const INTERVAL_MS = 10 * 60 * 1000;
const SKIP_NAMES = new Set(["thumbs.db", "desktop.ini", ".ds_store"]);

type Permission = "granted" | "prompt" | "denied";
type DirHandle = FileSystemDirectoryHandle & {
  queryPermission: (o: { mode: "read" }) => Promise<Permission>;
  requestPermission: (o: { mode: "read" }) => Promise<Permission>;
  values: () => AsyncIterable<FileSystemFileHandle | DirHandle>;
};

export type BackupSource = {
  id: string;
  name: string; // folder name, also the name under Files › Backup
  handle: DirHandle;
  mediaOnly: boolean; // photos and videos only (default) or every file
  addedAt: number;
  lastScanAt: number | null;
  lastQueued: number; // new files found by the last scan
};

export type SourceStatus = { permission: Permission; scanning: boolean; error: string | null };

type BackupState = {
  sources: BackupSource[];
  status: Record<string, SourceStatus>;
  loaded: boolean;
};

export const useBackup = create<BackupState>(() => ({ sources: [], status: {}, loaded: false }));

export function backupSupported() {
  return typeof window !== "undefined" && "showDirectoryPicker" in window;
}

const DEFAULT_STATUS: SourceStatus = { permission: "prompt", scanning: false, error: null };

function setStatus(id: string, patch: Partial<SourceStatus>) {
  useBackup.setState((s) => ({
    status: { ...s.status, [id]: { ...DEFAULT_STATUS, ...(s.status[id] as SourceStatus | undefined), ...patch } },
  }));
}

async function saveSource(src: BackupSource) {
  await (await idb()).put(BACKUP_SOURCES, src, src.id);
  useBackup.setState((s) => ({ sources: [...s.sources.filter((x) => x.id !== src.id), src].sort((a, b) => a.addedAt - b.addedAt) }));
}

export async function loadSources() {
  const sources = ((await (await idb()).getAll(BACKUP_SOURCES)) as BackupSource[]).sort((a, b) => a.addedAt - b.addedAt);
  useBackup.setState({ sources, loaded: true });
  for (const src of sources) {
    const permission = await src.handle.queryPermission({ mode: "read" }).catch(() => "denied" as const);
    setStatus(src.id, { permission });
  }
  return sources;
}

/** Opens the folder picker. Must be called from a click. */
export async function addSource(): Promise<BackupSource | null> {
  let handle: DirHandle;
  try {
    handle = await (window as unknown as { showDirectoryPicker: (o: object) => Promise<DirHandle> }).showDirectoryPicker({
      mode: "read",
      id: "tele-shelf-backup",
    });
  } catch (e) {
    if ((e as DOMException).name === "AbortError") return null;
    throw e;
  }
  for (const existing of useBackup.getState().sources) {
    if (await existing.handle.isSameEntry(handle)) throw new Error(`“${handle.name}” is already backed up.`);
  }
  const src: BackupSource = {
    id: crypto.randomUUID(),
    name: handle.name,
    handle,
    mediaOnly: true,
    addedAt: Date.now(),
    lastScanAt: null,
    lastQueued: 0,
  };
  await saveSource(src);
  setStatus(src.id, { permission: "granted" });
  void scanSource(src.id);
  return src;
}

export async function removeSource(id: string) {
  const db = await idb();
  await db.delete(BACKUP_SOURCES, id);
  await db.delete(BACKUP_SEEN, IDBKeyRange.bound(`${id}:`, `${id}:￿`));
  useBackup.setState((s) => ({ sources: s.sources.filter((x) => x.id !== id) }));
}

export async function setMediaOnly(id: string, mediaOnly: boolean) {
  const src = useBackup.getState().sources.find((s) => s.id === id);
  if (!src) return;
  await saveSource({ ...src, mediaOnly });
  void scanSource(id);
}

/** Re-grants access after a browser restart. Must be called from a click. */
export async function resumeSource(id: string) {
  const src = useBackup.getState().sources.find((s) => s.id === id);
  if (!src) return;
  const permission = await src.handle.requestPermission({ mode: "read" });
  setStatus(id, { permission });
  if (permission === "granted") void scanSource(id);
}

function wanted(file: File, mediaOnly: boolean) {
  if (SKIP_NAMES.has(file.name.toLowerCase()) || file.name.startsWith(".") || file.size === 0) return false;
  if (!mediaOnly) return true;
  return file.type.startsWith("image/") || file.type.startsWith("video/") || /\.(heic|heif|dng|cr2|nef|arw|raf|orf|rw2)$/i.test(file.name);
}

async function* walk(dir: DirHandle, path: string[]): AsyncGenerator<{ file: File; path: string[] }> {
  for await (const entry of dir.values()) {
    if (entry.name.startsWith(".") || entry.name.startsWith("$")) continue; // hidden and system folders
    if (entry.kind === "file") {
      try {
        yield { file: await (entry as FileSystemFileHandle).getFile(), path };
      } catch {
        /* unreadable (locked, removed meanwhile): try next scan */
      }
    } else {
      yield* walk(entry as DirHandle, [...path, entry.name]);
    }
  }
}

const queued = new Set<string>(); // keys currently in the upload queue
const seenKey = (srcId: string, path: string[], f: File) => `${srcId}:${[...path, f.name].join("/")}:${f.size}:${f.lastModified}`;

/** Looks for new files in one folder and queues them. Returns how many were queued. */
export async function scanSource(id: string): Promise<number> {
  const src = useBackup.getState().sources.find((s) => s.id === id);
  const st = useBackup.getState().status[id];
  if (!src || st?.scanning) return 0;
  const permission = await src.handle.queryPermission({ mode: "read" }).catch(() => "denied" as const);
  setStatus(id, { permission });
  if (permission !== "granted") return 0;

  setStatus(id, { scanning: true, error: null });
  try {
    const db = await idb();
    const fresh: NewUpload[] = [];
    for await (const { file, path } of walk(src.handle, [])) {
      if (!wanted(file, src.mediaOnly)) continue;
      const key = seenKey(id, path, file);
      if (queued.has(key) || (await db.get(BACKUP_SEEN, key))) continue;
      queued.add(key);
      fresh.push({ file, relativeDir: [BACKUP_ROOT, src.name, ...path], tag: key });
    }
    if (fresh.length) useUploads.getState().add(fresh, null, "files");
    await saveSource({ ...src, lastScanAt: Date.now(), lastQueued: fresh.length });
    return fresh.length;
  } catch (e) {
    const message =
      (e as DOMException).name === "NotFoundError" ? "Folder not found. It may have been moved or deleted." : (e as Error).message;
    setStatus(id, { error: message });
    return 0;
  } finally {
    setStatus(id, { scanning: false });
  }
}

export async function scanAll() {
  for (const src of useBackup.getState().sources) await scanSource(src.id);
}

// Remember finished backups so the next scan skips them without re-reading them.
let unsubscribe: (() => void) | null = null;
let timer: ReturnType<typeof setInterval> | null = null;

function watchUploads() {
  const recorded = new Set<string>();
  unsubscribe = useUploads.subscribe(async (state) => {
    for (const item of state.items) {
      if (!item.tag || recorded.has(item.id)) continue;
      if (item.status === "done" || item.status === "duplicate") {
        recorded.add(item.id);
        queued.delete(item.tag);
        await (await idb()).put(BACKUP_SEEN, 1, item.tag).catch(() => {});
      } else if (item.status === "error" || item.status === "cancelled") {
        queued.delete(item.tag); // try again next scan
      }
    }
  });
}

/** Called once by the app shell after sign-in. */
export async function startAutoBackup() {
  if (!backupSupported() || timer) return;
  watchUploads();
  await loadSources();
  void scanAll();
  timer = setInterval(() => void scanAll(), INTERVAL_MS);
}

export function stopAutoBackup() {
  unsubscribe?.();
  unsubscribe = null;
  if (timer) clearInterval(timer);
  timer = null;
}
