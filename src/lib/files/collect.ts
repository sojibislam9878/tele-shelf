"use client";

import type { NewUpload } from "@/stores/uploads";

/** Files from an <input webkitdirectory>: keeps the folder structure. */
export function fromDirectoryInput(list: FileList): NewUpload[] {
  return Array.from(list).map((file) => {
    const parts = (file.webkitRelativePath || file.name).split("/");
    return { file, relativeDir: parts.slice(0, -1) };
  });
}

function readAllEntries(reader: FileSystemDirectoryReader): Promise<FileSystemEntry[]> {
  // readEntries returns results in batches; call until it returns none.
  return new Promise((resolve, reject) => {
    const all: FileSystemEntry[] = [];
    const next = () =>
      reader.readEntries((batch) => {
        if (!batch.length) resolve(all);
        else {
          all.push(...batch);
          next();
        }
      }, reject);
    next();
  });
}

async function walk(entry: FileSystemEntry, dir: string[], out: NewUpload[]) {
  if (entry.isFile) {
    const file = await new Promise<File>((res, rej) => (entry as FileSystemFileEntry).file(res, rej));
    out.push({ file, relativeDir: dir });
  } else if (entry.isDirectory) {
    const children = await readAllEntries((entry as FileSystemDirectoryEntry).createReader());
    for (const child of children) await walk(child, [...dir, entry.name], out);
  }
}

/** Files and folders from a drag & drop event (folders keep their structure). */
export async function fromDataTransfer(dt: DataTransfer): Promise<NewUpload[]> {
  const entries = Array.from(dt.items)
    .filter((i) => i.kind === "file")
    .map((i) => i.webkitGetAsEntry?.())
    .filter((e): e is FileSystemEntry => !!e);

  // Fallback for browsers without the entries API.
  if (!entries.length) return Array.from(dt.files).map((file) => ({ file }));

  const out: NewUpload[] = [];
  for (const entry of entries) await walk(entry, [], out);
  return out;
}
