"use client";

// Phone backup, inside the Tele-Shelf Android app (android-shell). The app's MediaBackup
// plugin lists the phone's photo and video folders; while Tele-Shelf is open we look for
// new files in the folders you picked and feed them to the normal upload queue, a few
// at a time, under Files › Backup › <folder>. Nothing runs while the app is closed.
import { create } from "zustand";
import { Capacitor, registerPlugin } from "@capacitor/core";
import { BACKUP_SEEN, idb, kvGet, kvSet } from "@/lib/storage/idb";
import { useUploads } from "@/stores/uploads";
import { BACKUP_ROOT } from "./backup";

export type PhoneAccess = "granted" | "denied" | "prompt";
export type PhoneFolder = { id: string; name: string; path: string | null; count: number; latest: number };
type PhoneMedia = { id: string; name: string; size: number; mime: string; modified: number; taken: number; folderId: string; uri: string };

type MediaBackupPlugin = {
  checkAccess(): Promise<{ access: PhoneAccess }>;
  requestAccess(): Promise<{ access: PhoneAccess }>;
  openSettings(): Promise<void>;
  listFolders(): Promise<{ folders: PhoneFolder[] }>;
  listMedia(o: { folderIds: string[] }): Promise<{ items: PhoneMedia[] }>;
  // Background (APK built after 2026-12-13; check with hasMethod first)
  checkBackground(): Promise<BackgroundStatus>;
  requestNotifications(): Promise<BackgroundStatus>;
  requestBatteryExemption(): Promise<BackgroundStatus>;
  startKeepAlive(o: { text: string }): Promise<void>;
  stopKeepAlive(): Promise<void>;
};

export type BackgroundStatus = { notifications: PhoneAccess; batteryExempt: boolean; running: boolean };

/** Whether the installed app has this native method (older APKs don't). */
function hasMethod(name: string) {
  const headers = (window as unknown as { Capacitor?: { PluginHeaders?: { name: string; methods?: { name: string }[] }[] } }).Capacitor
    ?.PluginHeaders;
  return !!headers?.find((h) => h.name === "MediaBackup")?.methods?.some((m) => m.name === name);
}

const MediaBackup = registerPlugin<MediaBackupPlugin>("MediaBackup");

const SETTINGS_KEY = "phoneBackup";
const INTERVAL_MS = 10 * 60 * 1000;
const RESUME_GAP_MS = 60 * 1000; // re-check on return to the app, at most once a minute
const IN_FLIGHT = 3; // files held in memory and queued at once

type Settings = { folders: Record<string, string>; wifiOnly: boolean; background?: boolean }; // folders: id -> name

type PhoneBackupState = Settings & {
  /** "app" = Android app with backup, "old-app" = Android app built before backup, "web" = a browser. */
  platform: "app" | "old-app" | "web";
  access: PhoneAccess | null;
  available: PhoneFolder[];
  loaded: boolean;
  scanning: boolean;
  lastScanAt: number | null;
  waiting: number; // new files found but not uploaded yet
  paused: string | null; // why backup is waiting (e.g. not on Wi-Fi)
  error: string | null;
  /** Keep running in the background while uploads are active (the app's notification). */
  background: boolean;
  backgroundSupported: boolean;
  backgroundStatus: BackgroundStatus | null;
};

function detectPlatform(): PhoneBackupState["platform"] {
  if (typeof window === "undefined" || !Capacitor.isNativePlatform()) return "web";
  return Capacitor.isPluginAvailable("MediaBackup") ? "app" : "old-app";
}

export const usePhoneBackup = create<PhoneBackupState>(() => ({
  platform: "web",
  folders: {},
  wifiOnly: true,
  access: null,
  available: [],
  loaded: false,
  scanning: false,
  lastScanAt: null,
  waiting: 0,
  paused: null,
  error: null,
  background: true,
  backgroundSupported: false,
  backgroundStatus: null,
}));

const set = usePhoneBackup.setState;
const get = usePhoneBackup.getState;

async function saveSettings() {
  const { folders, wifiOnly, background } = get();
  await kvSet(SETTINGS_KEY, { folders, wifiOnly, background } satisfies Settings);
}

/** Camera first, then folders with the newest photos. */
function sortFolders(list: PhoneFolder[]) {
  const camera = (f: PhoneFolder) => (/^DCIM\/Camera\/?$/i.test(f.path ?? "") || f.name.toLowerCase() === "camera" ? 0 : 1);
  return [...list].sort((a, b) => camera(a) - camera(b) || b.latest - a.latest);
}

export async function refreshFolders() {
  if (get().platform !== "app") return;
  try {
    const { access } = await MediaBackup.checkAccess();
    set({ access });
    if (access !== "granted") return;
    const { folders } = await MediaBackup.listFolders();
    set({ available: sortFolders(folders), error: null });
  } catch (e) {
    set({ error: (e as Error).message });
  }
}

/** Asks Android for photo access. Call from a click. */
export async function requestAccess() {
  const { access } = await MediaBackup.requestAccess();
  set({ access });
  if (access === "granted") await refreshFolders();
  return access;
}

export const openAppSettings = () => MediaBackup.openSettings();

export async function setFolder(folder: PhoneFolder, on: boolean) {
  const folders = { ...get().folders };
  if (on) folders[folder.id] = folder.name;
  else delete folders[folder.id];
  set({ folders });
  await saveSettings();
  if (on) void scan();
  else dropBacklog(folder.id);
}

export async function setWifiOnly(wifiOnly: boolean) {
  set({ wifiOnly });
  await saveSettings();
  pump();
}

// ---- scanning and feeding the upload queue ----

type Pending = { media: PhoneMedia; folderName: string; key: string };
let backlog: Pending[] = [];
const inQueue = new Set<string>(); // keys in the upload queue right now
const seenKey = (m: PhoneMedia) => `phone:${m.id}:${m.size}:${m.modified}`;

function dropBacklog(folderId: string) {
  backlog = backlog.filter((p) => p.media.folderId !== folderId);
  set({ waiting: backlog.length + inQueue.size });
}

/** Mobile data check. Unknown connection types (the API is missing) count as Wi-Fi. */
function onMobileData() {
  const type = (navigator as Navigator & { connection?: { type?: string } }).connection?.type;
  return type === "cellular";
}

/** Finds new files in the chosen folders. Returns how many are waiting. */
export async function scan(): Promise<number> {
  const s = get();
  if (s.platform !== "app" || s.scanning) return s.waiting;
  const ids = Object.keys(s.folders);
  if (!ids.length) return 0;
  set({ scanning: true, error: null });
  try {
    const { access } = await MediaBackup.checkAccess();
    set({ access });
    if (access !== "granted") return 0;
    const { items } = await MediaBackup.listMedia({ folderIds: ids });
    const db = await idb();
    const fresh: Pending[] = [];
    const known = new Set(backlog.map((p) => p.key));
    for (const media of items) {
      const key = seenKey(media);
      if (inQueue.has(key) || known.has(key) || (await db.get(BACKUP_SEEN, key))) continue;
      fresh.push({ media, key, folderName: get().folders[media.folderId] ?? "Phone" });
    }
    backlog = [...backlog, ...fresh];
    set({ lastScanAt: Date.now(), waiting: backlog.length + inQueue.size });
    pump();
    return backlog.length + inQueue.size;
  } catch (e) {
    set({ error: (e as Error).message });
    return 0;
  } finally {
    set({ scanning: false });
  }
}

/** content://… -> a URL the app's web view serves from the phone. */
function readableUrl(uri: string) {
  const url = Capacitor.convertFileSrc(uri);
  return url.startsWith("content://") ? `${location.origin}/_capacitor_content_${uri.slice("content:/".length)}` : url;
}

let pumping = false;

/** Keeps a few backup files in the upload queue until the backlog is empty. */
function pump() {
  if (pumping) return;
  pumping = true;
  void (async () => {
    try {
      while (backlog.length && inQueue.size < IN_FLIGHT) {
        if (get().wifiOnly && onMobileData()) {
          set({ paused: "Waiting for Wi-Fi" });
          return;
        }
        set({ paused: null });
        const next = backlog.shift()!;
        if (!get().folders[next.media.folderId]) continue; // folder switched off meanwhile
        try {
          const res = await fetch(readableUrl(next.media.uri));
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const blob = await res.blob();
          const file = new File([blob], next.media.name, { type: next.media.mime || blob.type, lastModified: next.media.taken });
          inQueue.add(next.key);
          useUploads.getState().add([{ file, relativeDir: [BACKUP_ROOT, next.folderName], tag: next.key }], null, "files");
        } catch (e) {
          // Deleted or unreadable since the scan: the next scan tries again if it's still there.
          console.warn("[phone-backup] skipped", next.media.name, (e as Error).message);
        }
        set({ waiting: backlog.length + inQueue.size });
      }
    } finally {
      pumping = false;
      syncKeepAlive();
    }
  })();
}

// Record finished uploads so later scans skip them; top the queue up as items finish.
function watchUploads() {
  return useUploads.subscribe((state) => {
    syncKeepAlive();
    let changed = false;
    for (const item of state.items) {
      if (!item.tag || !inQueue.has(item.tag)) continue;
      if (item.status === "done" || item.status === "duplicate") {
        inQueue.delete(item.tag);
        void idb()
          .then((db) => db.put(BACKUP_SEEN, 1, item.tag!))
          .catch(() => {});
        changed = true;
      } else if (item.status === "error" || item.status === "cancelled") {
        inQueue.delete(item.tag); // tried again on the next scan
        changed = true;
      }
    }
    if (changed) {
      set({ waiting: backlog.length + inQueue.size });
      pump();
    }
  });
}

// ---- keeping the app alive in the background ----
// While anything is uploading (backup or a normal upload), the app runs a foreground service
// with a notification, so Android doesn't freeze it when you switch apps or lock the screen.

const ACTIVE_UPLOAD = ["queued", "hashing", "uploading", "saving"];
let keepAliveOn = false;
let keepAliveText = "";
let keepAliveTimer: ReturnType<typeof setTimeout> | null = null;

export async function refreshBackground() {
  if (!get().backgroundSupported) return;
  try {
    set({ backgroundStatus: await MediaBackup.checkBackground() });
  } catch {
    /* older app */
  }
}

export async function setBackground(on: boolean) {
  set({ background: on });
  await saveSettings();
  syncKeepAlive();
}

export async function allowNotifications() {
  set({ backgroundStatus: await MediaBackup.requestNotifications() });
}

/** Opens Android's "allow background activity" dialog; the status refreshes on return. */
export async function allowBattery() {
  set({ backgroundStatus: await MediaBackup.requestBatteryExemption() });
}

/** Starts, updates or stops the background notification to match the upload queue. */
function syncKeepAlive() {
  if (keepAliveTimer) return; // coalesce bursts of queue updates
  keepAliveTimer = setTimeout(() => {
    keepAliveTimer = null;
    void applyKeepAlive();
  }, 1000);
}

async function applyKeepAlive() {
  const s = get();
  if (!s.backgroundSupported) return;
  const items = useUploads.getState().items.filter((i) => ACTIVE_UPLOAD.includes(i.status));
  const count = items.length + backlog.length;
  const want = s.background && count > 0;
  try {
    if (want) {
      const backingUp = backlog.length > 0 || items.some((i) => i.tag?.startsWith("phone:"));
      const text = `${backingUp ? "Backing up" : "Uploading"} ${count} ${count === 1 ? "file" : "files"}`;
      if (!keepAliveOn || text !== keepAliveText) {
        await MediaBackup.startKeepAlive({ text });
        keepAliveOn = true;
        keepAliveText = text;
      }
    } else if (keepAliveOn) {
      await MediaBackup.stopKeepAlive();
      keepAliveOn = false;
      keepAliveText = "";
    }
  } catch (e) {
    // Usually: Android won't start it because the app is already in the background.
    // It starts next time the app is open with uploads running.
    console.warn("[phone-backup] keep-alive:", (e as Error).message);
  }
}

let started = false;

/** Called once by the app shell after sign-in. Does nothing outside the Android app. */
export async function startPhoneBackup() {
  if (started) return;
  const platform = detectPlatform();
  set({ platform });
  if (platform !== "app") return;
  started = true;
  const saved = await kvGet<Settings>(SETTINGS_KEY);
  if (saved) set({ folders: saved.folders ?? {}, wifiOnly: saved.wifiOnly ?? true, background: saved.background ?? true });
  set({ backgroundSupported: hasMethod("startKeepAlive") });
  void refreshBackground();
  set({ loaded: true });
  watchUploads();
  await refreshFolders();
  void scan();
  setInterval(() => void scan(), INTERVAL_MS);

  let lastResume = Date.now();
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") return;
    void refreshBackground(); // e.g. back from Android's settings dialogs
    if (Date.now() - lastResume < RESUME_GAP_MS) return;
    lastResume = Date.now();
    void refreshFolders().then(() => scan());
  });
  // Wi-Fi came back: carry on.
  (navigator as Navigator & { connection?: EventTarget }).connection?.addEventListener?.("change", () => pump());
}

/** For the Backup page: platform detection without starting anything. */
export function phonePlatform() {
  return detectPlatform();
}
