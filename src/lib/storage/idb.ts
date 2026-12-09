"use client";

// IndexedDB: key-value store (session, settings) and a thumbnail cache.
import { openDB, type IDBPDatabase } from "idb";

const DB_NAME = "tele-shelf";
const KV = "kv";
const THUMBS = "thumbs"; // fileId -> Blob
export const BACKUP_SOURCES = "backupSources"; // id -> BackupSource (holds a FileSystemDirectoryHandle)
export const BACKUP_SEEN = "backupSeen"; // "<sourceId>:<path>:<size>:<mtime>" -> 1

let dbPromise: Promise<IDBPDatabase> | null = null;

function db() {
  dbPromise ??= openDB(DB_NAME, 3, {
    upgrade(d) {
      if (!d.objectStoreNames.contains(KV)) d.createObjectStore(KV);
      if (!d.objectStoreNames.contains(THUMBS)) d.createObjectStore(THUMBS);
      if (!d.objectStoreNames.contains(BACKUP_SOURCES)) d.createObjectStore(BACKUP_SOURCES);
      if (!d.objectStoreNames.contains(BACKUP_SEEN)) d.createObjectStore(BACKUP_SEEN);
    },
  });
  return dbPromise;
}

export { db as idb };

export async function kvGet<T>(key: string): Promise<T | undefined> {
  try {
    return (await (await db()).get(KV, key)) as T | undefined;
  } catch {
    return undefined; // IndexedDB unavailable (private mode, blocked storage)
  }
}

export async function kvSet(key: string, value: unknown): Promise<void> {
  try {
    await (await db()).put(KV, value, key);
  } catch {
    /* non-fatal: value stays in memory only */
  }
}

export async function kvDelete(key: string): Promise<void> {
  try {
    await (await db()).delete(KV, key);
  } catch {
    /* ignore */
  }
}

export async function thumbGet(fileId: string): Promise<Blob | undefined> {
  try {
    return (await (await db()).get(THUMBS, fileId)) as Blob | undefined;
  } catch {
    return undefined;
  }
}

export async function thumbSet(fileId: string, blob: Blob): Promise<void> {
  try {
    await (await db()).put(THUMBS, blob, fileId);
  } catch {
    /* cache is best-effort */
  }
}

export async function thumbDelete(fileId: string): Promise<void> {
  try {
    await (await db()).delete(THUMBS, fileId);
  } catch {
    /* ignore */
  }
}

/** Clears all local data (used on sign-out). */
export async function clearAllLocalData(): Promise<void> {
  try {
    const d = await db();
    await Promise.all([d.clear(KV), d.clear(THUMBS), d.clear(BACKUP_SOURCES), d.clear(BACKUP_SEEN)]);
  } catch {
    /* ignore */
  }
}
