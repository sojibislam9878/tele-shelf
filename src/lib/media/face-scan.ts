"use client";

import { api } from "@/lib/api/client";
import { loadThumbnail } from "./thumb-loader";
import { decodeDescriptor, detectFaces, distance, encodeDescriptor, loadFaceModels, loadImage } from "./faces";
import { createScanner } from "./scanner";
import type { FaceInput, FileDTO } from "@/types";

// Two faces closer than this are treated as the same person.
// Lower = stricter (fewer wrong merges, more duplicates to merge by hand).
const SAME_PERSON = 0.5;

type Cluster = { id: string; isNew: boolean; sum: Float32Array; n: number };
let clusters: Cluster[] | null = null;
let onChange: (() => void) | null = null;

export function setFaceScanContext(changed: () => void) {
  onChange = changed;
}

/** Running mean embedding per person, built from faces already saved. */
async function loadClusters(): Promise<Cluster[]> {
  const { faces } = await api.faces();
  const byPerson = new Map<string, Cluster>();
  for (const f of faces) {
    if (!f.personId) continue;
    const d = decodeDescriptor(f.descriptor);
    let c = byPerson.get(f.personId);
    if (!c) byPerson.set(f.personId, (c = { id: f.personId, isNew: false, sum: new Float32Array(128), n: 0 }));
    for (let i = 0; i < 128; i++) c.sum[i] += d[i];
    c.n++;
  }
  return [...byPerson.values()];
}

function assign(d: Float32Array): Cluster {
  let best: Cluster | null = null;
  let bestDist = Infinity;
  for (const c of clusters!) {
    const mean = c.sum.map((v) => v / c.n);
    const dist = distance(d, mean);
    if (dist < bestDist) [best, bestDist] = [c, dist];
  }
  if (!best || bestDist > SAME_PERSON) {
    best = { id: `new-${crypto.randomUUID()}`, isNew: true, sum: new Float32Array(128), n: 0 };
    clusters!.push(best);
  }
  for (let i = 0; i < 128; i++) best.sum[i] += d[i];
  best.n++;
  return best;
}

export const faceScan = createScanner<FileDTO>({
  next: async () => {
    clusters ??= await loadClusters();
    await loadFaceModels();
    const { files, remaining } = await api.facesPending();
    return { items: files, remaining };
  },
  run: async (files) => {
    const results: { fileId: string; faces: FaceInput[] }[] = [];
    for (const file of files) {
      const url = await loadThumbnail(file.id, file.thumbMsgId);
      let faces: FaceInput[] = [];
      if (url) {
        try {
          const detected = await detectFaces(await loadImage(url));
          faces = detected.map((f) => {
            const c = assign(f.descriptor);
            return {
              box: f.box,
              descriptor: encodeDescriptor(f.descriptor),
              score: f.score,
              personId: c.isNew ? null : c.id,
              newPerson: c.isNew ? c.id : null,
            };
          });
        } catch (e) {
          console.warn("[faces]", file.name, e);
        }
      }
      results.push({ fileId: file.id, faces });
    }
    const { created } = await api.saveFaces(results);
    // New people now have real ids.
    for (const c of clusters!) {
      if (c.isNew && created[c.id]) {
        c.id = created[c.id];
        c.isNew = false;
      }
    }
  },
  onBatch: () => onChange?.(),
});

/** Forget cached groupings (after a merge, the means change). */
export function resetFaceClusters() {
  clusters = null;
}
