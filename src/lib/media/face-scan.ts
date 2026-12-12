"use client";

import type { Api } from "telegram";
import { api } from "@/lib/api/client";
import { getAuthorizedClient } from "@/lib/telegram/client";
import { fileToBlob } from "@/lib/telegram/download";
import { loadThumbnail } from "./thumb-loader";
import { decodeDescriptor, detectFaces, encodeDescriptor, faceCanvas, isGoodFace, loadFaceModels, loadImage } from "./faces";
import { distanceToPerson, regroup, SAME_PERSON, SAME_PERSON_STRICT, type FaceRow } from "./face-groups";
import { createScanner } from "./scanner";
import type { FaceInput, FileDTO } from "@/types";

// While scanning, each face is matched against people found so far (a quick first guess).
// When a scan finishes, every face is regrouped from scratch (face-groups.ts), which joins
// people that were split and drops one-off faces.
//
// Faces are read from the photo at 1024 px, not the 320 px thumbnail: new uploads right after
// uploading (the photo is still in memory), older photos by downloading the original on Wi-Fi.
// The thumbnail is the fallback (videos, mobile data, big or undecodable files).

const KEEP = 40; // faces remembered per person for matching (the clearest ones)

type Group = { id: string; isNew: boolean; faces: Float32Array[] };
let groups: Group[] | null = null;
let onChange: (() => void) | null = null;
let peerRef: Api.TypeInputPeer | null = null;

const MAX_ORIGINAL = 30 * 1024 * 1024; // bigger photos use the thumbnail rather than a long download

export function setFaceScanContext(peer: Api.TypeInputPeer | null, changed: () => void) {
  peerRef = peer;
  onChange = changed;
}

function onMobileData() {
  return (navigator as Navigator & { connection?: { type?: string } }).connection?.type === "cellular";
}

/** Detects faces and matches each to a person (a first guess; the regroup refines it). */
async function facesIn(source: HTMLImageElement | HTMLCanvasElement): Promise<FaceInput[]> {
  const detected = await detectFaces(source);
  groups ??= await loadGroups(); // a regroup may have reset it meanwhile
  return detected.map((f) => {
    const g = assign(f.descriptor, !!f.box.good);
    return {
      box: f.box,
      descriptor: encodeDescriptor(f.descriptor),
      score: f.score,
      personId: g && !g.isNew ? g.id : null,
      newPerson: g?.isNew ? g.id : null,
    };
  });
}

/** The best image we can get for an existing photo: the original at 1024 px, else its thumbnail. */
async function sourceFor(file: FileDTO): Promise<HTMLImageElement | HTMLCanvasElement | null> {
  if (peerRef && file.mimeType.startsWith("image/") && Number(file.size) <= MAX_ORIGINAL && !onMobileData()) {
    try {
      const client = await getAuthorizedClient();
      const canvas = await faceCanvas(await fileToBlob(client, peerRef, file.chunks, file.mimeType));
      if (canvas) return canvas;
    } catch (e) {
      console.warn("[faces] original unavailable, using the thumbnail:", file.name, e);
    }
  }
  const url = await loadThumbnail(file.id, file.thumbMsgId);
  return url ? loadImage(url) : null;
}

function rememberNewPeople(created: Record<string, string>) {
  for (const g of groups ?? []) {
    if (g.isNew && created[g.id]) {
      g.id = created[g.id];
      g.isNew = false;
    }
  }
}

// ---- right after an upload ----

const MAX_WAITING = 4; // photos held in memory for face detection; beyond that the scanner does them later
let waiting = 0;
let chain: Promise<void> = Promise.resolve();
let regroupTimer: ReturnType<typeof setTimeout> | null = null;

/**
 * Finds faces in a photo that was just uploaded, from the full image. Runs one at a time in
 * the background; if too many are waiting, the photo is left for the normal scan instead.
 */
export function scanUploadedPhoto(fileId: string, photo: Blob) {
  if (waiting >= MAX_WAITING) return;
  waiting++;
  chain = chain
    .then(async () => {
      groups ??= await loadGroups();
      const canvas = await faceCanvas(photo);
      if (!canvas) return; // the scanner will use the thumbnail
      const faces = await facesIn(canvas);
      const { created } = await api.saveFaces([{ fileId, faces }]);
      rememberNewPeople(created);
      // Tidy the grouping once uploads go quiet.
      if (regroupTimer) clearTimeout(regroupTimer);
      regroupTimer = setTimeout(() => void regroupFaces().catch(() => {}), 30_000);
    })
    .catch((e) => console.warn("[faces] after upload:", e))
    .finally(() => {
      waiting--;
    });
}

async function loadGroups(): Promise<Group[]> {
  const { faces } = await api.faces();
  const byPerson = new Map<string, Group>();
  for (const f of faces) {
    if (!f.personId || !isGoodFace(f.box, f.score)) continue;
    let g = byPerson.get(f.personId);
    if (!g) byPerson.set(f.personId, (g = { id: f.personId, isNew: false, faces: [] }));
    if (g.faces.length < KEEP) g.faces.push(decodeDescriptor(f.descriptor));
  }
  return [...byPerson.values()];
}

/** Closest person for a face; good faces may start a new one, doubtful faces may not. */
function assign(d: Float32Array, good: boolean): Group | null {
  let best: Group | null = null;
  let bestDist = Infinity;
  for (const g of groups!) {
    const dist = distanceToPerson(d, g.faces);
    if (dist < bestDist) [best, bestDist] = [g, dist];
  }
  // A quick guess while scanning: a little stricter than the regroup, which has the full picture.
  const limit = good ? SAME_PERSON - 0.05 : SAME_PERSON_STRICT;
  if (best && bestDist <= limit) {
    if (good && best.faces.length < KEEP) best.faces.push(d);
    return best;
  }
  if (!good) return null;
  const fresh: Group = { id: `new-${crypto.randomUUID()}`, isNew: true, faces: [d] };
  groups!.push(fresh);
  return fresh;
}

/** Regroups every face from scratch and saves what changed. Returns how many faces moved. */
export async function regroupFaces(): Promise<{ moved: number; removed: number }> {
  const { faces, people } = await api.faces();
  const rows: FaceRow[] = faces.map((f) => ({
    id: f.id,
    fileId: f.fileId,
    personId: f.personId,
    descriptor: decodeDescriptor(f.descriptor),
    good: isGoodFace(f.box, f.score),
  }));
  const moves = regroup(rows, people);
  groups = null; // rebuilt from the new grouping next time
  if (!moves.size) return { moved: 0, removed: 0 };
  const res = await api.regroupFaces([...moves].map(([faceId, to]) => ({ faceId, to })));
  onChange?.();
  return res;
}

export const faceScan = createScanner<FileDTO>({
  next: async () => {
    groups ??= await loadGroups();
    await loadFaceModels();
    const { files, remaining } = await api.facesPending();
    return { items: files, remaining };
  },
  run: async (files) => {
    const results: { fileId: string; faces: FaceInput[] }[] = [];
    for (const file of files) {
      let faces: FaceInput[] = [];
      try {
        const source = await sourceFor(file);
        if (source) faces = await facesIn(source);
      } catch (e) {
        console.warn("[faces]", file.name, e);
      }
      results.push({ fileId: file.id, faces });
    }
    const { created } = await api.saveFaces(results);
    rememberNewPeople(created); // new people now have real ids
  },
  onBatch: () => onChange?.(),
  // After new faces were found, tidy up the whole grouping.
  onDone: async (processed) => {
    if (processed > 0) await regroupFaces();
  },
});

/** Forget cached groupings (after a merge, the people change). */
export function resetFaceClusters() {
  groups = null;
}
