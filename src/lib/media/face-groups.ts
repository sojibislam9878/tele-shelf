// Grouping faces into people. Pure functions (no browser or network), so they can be tested.
//
// Distances are between 128-number face embeddings (face-api): ~0.4 is clearly the same person,
// ~0.6 is the usual "probably the same" limit, above ~0.7 is someone else.

/** Two groups of good faces closer than this (on average, every face to every face) are one person. */
export const SAME_PERSON = 0.6; // tested on simulated faces: joins splits, no wrong merges up to 0.62
/** A doubtful face (small, side-on) joins a person only when this close. */
export const SAME_PERSON_STRICT = 0.5;
/** Fewer good faces than this don't make a person of their own. */
export const MIN_FACES = 2;
const NEAREST = 3; // compare with a person's few closest faces, not their average
/** Clustering memory grows with the square of this (2500 faces ≈ 50 MB); beyond it, faces join like doubtful ones. */
const MAX_CLUSTERED = 2500;

export type FaceRow = { id: string; fileId: string; personId: string | null; descriptor: Float32Array; good: boolean };
/** Named or hidden people are the user's own decisions: never merged together or emptied. */
export type PersonRow = { id: string; anchored: boolean };
/** personId, null (nobody), or "new:<n>" for a person to create. */
export type Target = string | null;

export function distance(a: Float32Array, b: Float32Array) {
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += (a[i] - b[i]) ** 2;
  return Math.sqrt(sum);
}

/** How far a face is from a person: the mean of its NEAREST closest faces of theirs. */
export function distanceToPerson(d: Float32Array, faces: Float32Array[]) {
  if (!faces.length) return Infinity;
  const ds = faces.map((f) => distance(d, f)).sort((a, b) => a - b);
  const k = Math.min(NEAREST, ds.length);
  return ds.slice(0, k).reduce((s, x) => s + x, 0) / k;
}

/**
 * Average-linkage clustering of faces with one rule: two faces from the same photo are never
 * the same person. Returns groups as lists of indexes into `faces`. O(n²) memory.
 */
export function cluster(faces: { fileId: string; descriptor: Float32Array }[], threshold = SAME_PERSON): number[][] {
  const n = faces.length;
  if (n === 0) return [];
  const D = new Float64Array(n * n);
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const d = faces[i].fileId === faces[j].fileId ? Infinity : distance(faces[i].descriptor, faces[j].descriptor);
      D[i * n + j] = D[j * n + i] = d;
    }
  }
  const alive = new Uint8Array(n).fill(1);
  const size = new Int32Array(n).fill(1);
  const members: number[][] = Array.from({ length: n }, (_, i) => [i]);
  // Nearest live neighbour of each cluster, kept up to date.
  const nn = new Int32Array(n).fill(-1);
  const nnd = new Float64Array(n).fill(Infinity);
  const refresh = (i: number) => {
    nn[i] = -1;
    nnd[i] = Infinity;
    for (let j = 0; j < n; j++) {
      if (j !== i && alive[j] && D[i * n + j] < nnd[i]) [nn[i], nnd[i]] = [j, D[i * n + j]];
    }
  };
  for (let i = 0; i < n; i++) refresh(i);

  for (;;) {
    let a = -1;
    for (let i = 0; i < n; i++) if (alive[i] && nn[i] >= 0 && (a < 0 || nnd[i] < nnd[a])) a = i;
    if (a < 0 || nnd[a] > threshold) break;
    const b = nn[a];
    // Merge b into a. Average linkage (Lance–Williams); Infinity carries the same-photo rule.
    for (let k = 0; k < n; k++) {
      if (!alive[k] || k === a || k === b) continue;
      const d = (size[a] * D[a * n + k] + size[b] * D[b * n + k]) / (size[a] + size[b]);
      D[a * n + k] = D[k * n + a] = d;
    }
    size[a] += size[b];
    members[a].push(...members[b]);
    alive[b] = 0;
    for (let i = 0; i < n; i++) if (alive[i] && (i === a || nn[i] === a || nn[i] === b)) refresh(i);
    // A merge can only bring clusters further apart from others, except from a itself.
    for (let i = 0; i < n; i++) if (alive[i] && i !== a && D[i * n + a] < nnd[i]) [nn[i], nnd[i]] = [a, D[i * n + a]];
  }
  return members.filter((_, i) => alive[i]);
}

/**
 * Works out who every face belongs to, from scratch, keeping the user's decisions:
 * faces of named or hidden people stay put, and two such people are never merged.
 * Returns only the faces whose person changes.
 */
export function regroup(faces: FaceRow[], people: PersonRow[]): Map<string, Target> {
  const anchored = new Set(people.filter((p) => p.anchored).map((p) => p.id));
  const target = new Map<string, Target>(); // faceId -> where it should be
  let fresh = 0;
  const pending: { fs: FaceRow[]; votes: Map<string, number> }[] = []; // unanchored groups

  // 1. Cluster the good faces.
  const good = faces.filter((f) => f.good).slice(0, MAX_CLUSTERED);
  const clustered = new Set(good.map((f) => f.id));
  for (const group of cluster(good)) {
    const fs = group.map((i) => good[i]);
    const anchors = [...new Set(fs.map((f) => f.personId).filter((p): p is string => !!p && anchored.has(p)))];
    if (anchors.length === 1) {
      for (const f of fs) target.set(f.id, f.personId && anchored.has(f.personId) ? f.personId : anchors[0]);
    } else if (anchors.length > 1) {
      // Two of the user's people look alike: unanchored faces go to the closer one.
      const byAnchor = new Map(anchors.map((a) => [a, fs.filter((f) => f.personId === a).map((f) => f.descriptor)]));
      for (const f of fs) {
        if (f.personId && anchored.has(f.personId)) target.set(f.id, f.personId);
        else target.set(f.id, anchors.reduce((best, a) => (distanceToPerson(f.descriptor, byAnchor.get(a)!) < distanceToPerson(f.descriptor, byAnchor.get(best)!) ? a : best)));
      }
    } else if (fs.length >= MIN_FACES) {
      // Keep the id of the existing person most of these faces belong to, unless a bigger
      // group already kept it (one old person split in two): then the next best, or a new one.
      const votes = new Map<string, number>();
      for (const f of fs) if (f.personId && !anchored.has(f.personId)) votes.set(f.personId, (votes.get(f.personId) ?? 0) + 1);
      pending.push({ fs, votes });
    } else {
      for (const f of fs) target.set(f.id, null); // seen once: not a person (yet)
    }
  }
  pending.sort((x, y) => y.fs.length - x.fs.length);
  const kept = new Set<string>();
  for (const { fs, votes } of pending) {
    const keep = [...votes].sort((x, y) => y[1] - x[1]).find(([id]) => !kept.has(id))?.[0];
    if (keep) kept.add(keep);
    const id = keep ?? `new:${fresh++}`;
    for (const f of fs) target.set(f.id, id);
  }

  // 2. Doubtful faces join the closest person if they're very close; their own person stays if anchored.
  const byPerson = new Map<string, Float32Array[]>();
  for (const f of good) {
    const t = target.get(f.id);
    if (t) (byPerson.get(t) ?? byPerson.set(t, []).get(t)!).push(f.descriptor);
  }
  for (const f of faces) {
    if (clustered.has(f.id)) continue;
    if (f.personId && anchored.has(f.personId)) {
      target.set(f.id, f.personId);
      continue;
    }
    let best: string | null = null;
    let bestD = SAME_PERSON_STRICT;
    for (const [p, ds] of byPerson) {
      const d = distanceToPerson(f.descriptor, ds);
      if (d <= bestD) [best, bestD] = [p, d];
    }
    target.set(f.id, best);
  }

  // 3. Only what changes.
  const moves = new Map<string, Target>();
  for (const f of faces) {
    const t = target.get(f.id) ?? null;
    if (t !== f.personId) moves.set(f.id, t);
  }
  return moves;
}
