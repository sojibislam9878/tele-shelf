"use client";

import { createSHA256 } from "hash-wasm";

const SLICE = 8 * 1024 * 1024;

/** Streaming SHA-256 of a File/Blob without loading it all into memory. */
export async function sha256File(file: Blob, onProgress?: (fraction: number) => void): Promise<string> {
  const hasher = await createSHA256();
  hasher.init();
  for (let offset = 0; offset < file.size; offset += SLICE) {
    const buf = new Uint8Array(await file.slice(offset, offset + SLICE).arrayBuffer());
    hasher.update(buf);
    onProgress?.(Math.min(1, (offset + buf.length) / file.size));
  }
  return hasher.digest("hex");
}
