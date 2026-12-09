"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useAppSession } from "@/components/layout/app-session";
import { saveStreamToDisk } from "@/lib/telegram/download";
import { storedBytes, streamPlain } from "@/lib/files/file-io";
import type { FileDTO } from "@/types";

type DirHandle = {
  getFileHandle: (
    name: string,
    opts: { create: boolean },
  ) => Promise<{ createWritable: () => Promise<{ write: (d: Uint8Array) => Promise<void>; close: () => Promise<void>; abort: () => Promise<void> }> }>;
};
type DirPickerWindow = Window & { showDirectoryPicker?: (opts: { mode: "readwrite" }) => Promise<DirHandle> };

/** Gives each file a unique name inside one folder ("a.jpg", "a (2).jpg"). */
function uniqueNames(files: FileDTO[]) {
  const used = new Map<string, number>();
  return files.map((f) => {
    const n = (used.get(f.name) ?? 0) + 1;
    used.set(f.name, n);
    if (n === 1) return f.name;
    const dot = f.name.lastIndexOf(".");
    return dot > 0 ? `${f.name.slice(0, dot)} (${n})${f.name.slice(dot)}` : `${f.name} (${n})`;
  });
}

/** Downloads with per-file progress (0..1). Call these straight from a click. */
export function useDownload() {
  const { peer } = useAppSession();
  const [progress, setProgress] = useState<Record<string, number>>({});

  const track = (f: FileDTO) => {
    let done = 0;
    const total = Math.max(1, storedBytes(f));
    setProgress((p) => ({ ...p, [f.id]: 0 }));
    return (n: number) => {
      done += n;
      setProgress((p) => ({ ...p, [f.id]: done / total }));
    };
  };
  const untrack = (f: FileDTO) =>
    setProgress((p) => {
      const rest = { ...p };
      delete rest[f.id];
      return rest;
    });

  function download(f: FileDTO) {
    const onBytes = track(f);
    return saveStreamToDisk(f.name, f.mimeType, (sink) => streamPlain(peer, f, sink, onBytes))
      .catch((e) => toast.error(`Couldn't download ${f.name}`, { description: (e as Error).message }))
      .finally(() => untrack(f));
  }

  /** Several files: into one chosen folder where supported, otherwise one by one. */
  async function downloadMany(files: FileDTO[]) {
    if (files.length === 1) return void download(files[0]);
    const w = window as DirPickerWindow;
    if (!w.showDirectoryPicker) {
      for (const f of files) await download(f);
      return;
    }
    let dir: DirHandle;
    try {
      dir = await w.showDirectoryPicker({ mode: "readwrite" });
    } catch (e) {
      if ((e as DOMException).name === "AbortError") return;
      throw e;
    }
    const names = uniqueNames(files);
    let failed = 0;
    for (const [i, f] of files.entries()) {
      const onBytes = track(f);
      try {
        const out = await (await dir.getFileHandle(names[i], { create: true })).createWritable();
        try {
          await streamPlain(peer, f, (d) => out.write(d), onBytes);
          await out.close();
        } catch (e) {
          await out.abort().catch(() => {});
          throw e;
        }
      } catch (e) {
        failed++;
        console.error("[download]", f.name, e);
      } finally {
        untrack(f);
      }
    }
    if (failed) toast.error(`${failed} of ${files.length} downloads failed`);
    else toast.success(`Downloaded ${files.length} files`);
  }

  return { download, downloadMany, progress };
}
