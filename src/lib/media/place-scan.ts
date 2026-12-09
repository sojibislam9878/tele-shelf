"use client";

import type { Api } from "telegram";
import { api } from "@/lib/api/client";
import { getAuthorizedClient } from "@/lib/telegram/client";
import { downloadHeads } from "@/lib/telegram/download";
import { readExif } from "./exif";
import { placeFor } from "./places";
import { createScanner } from "./scanner";
import type { FileDTO } from "@/types";

let peerRef: Api.TypeInputPeer | null = null;
let onChange: (() => void) | null = null;

export function setPlaceScanContext(peer: Api.TypeInputPeer, changed: () => void) {
  peerRef = peer;
  onChange = changed;
}

/**
 * Reads GPS for photos uploaded before Places existed. Only the first
 * 128 KB of each original is downloaded (EXIF sits at the start of the file).
 */
export const placeScan = createScanner<FileDTO>({
  next: async () => {
    const { files, remaining } = await api.metaPending();
    return { items: files, remaining };
  },
  run: async (files) => {
    if (!peerRef) throw new Error("Not connected");
    const client = await getAuthorizedClient();
    const firstChunk = (f: FileDTO) => [...f.chunks].sort((a, b) => a.index - b.index)[0]?.messageId;
    const heads = await downloadHeads(client, peerRef, files.map(firstChunk).filter((id): id is number => !!id));
    const results = await Promise.all(
      files.map(async (f) => {
        const head = heads.get(firstChunk(f));
        const exif = head ? await readExif(head, f.mimeType) : null;
        if (exif?.latitude == null || exif.longitude == null) {
          return { id: f.id, latitude: null, longitude: null, city: null, country: null };
        }
        return { id: f.id, latitude: exif.latitude, longitude: exif.longitude, ...(await placeFor(exif.latitude, exif.longitude)) };
      }),
    );
    await api.saveMeta(results);
  },
  onBatch: () => onChange?.(),
});
