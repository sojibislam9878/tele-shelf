"use client";

import { useState } from "react";
import { useAppSession } from "@/components/layout/app-session";
import { getAuthorizedClient } from "@/lib/telegram/client";
import { saveStreamToDisk, streamFile } from "@/lib/telegram/download";
import type { FileDTO } from "@/types";

/** Download with per-file progress (0..1). Call `download` straight from a click. */
export function useDownload() {
  const { peer } = useAppSession();
  const [progress, setProgress] = useState<Record<string, number>>({});

  function download(f: FileDTO) {
    let done = 0;
    setProgress((p) => ({ ...p, [f.id]: 0 }));
    saveStreamToDisk(f.name, f.mimeType, async (sink) => {
      const client = await getAuthorizedClient();
      await streamFile(client, peer, f.chunks, sink, (n) => {
        done += n;
        setProgress((p) => ({ ...p, [f.id]: done / Number(f.size) }));
      });
    })
      .catch((e) => window.alert(`Download failed: ${(e as Error).message}`))
      .finally(() =>
        setProgress((p) => {
          const rest = { ...p };
          delete rest[f.id];
          return rest;
        }),
      );
  }

  return { download, progress };
}
