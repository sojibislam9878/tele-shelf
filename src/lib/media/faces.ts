"use client";

// On-device face detection + recognition (face-api, models served from /models/face).
// Runs on the thumbnails the app already has; photos never leave the browser.
import type { FaceBox } from "@/types";

type FaceApi = typeof import("@vladmandic/face-api");
let loading: Promise<FaceApi> | null = null;

/** Loads the library and the three models (~12 MB, cached by the browser after the first time). */
export function loadFaceModels(): Promise<FaceApi> {
  loading ??= (async () => {
    const faceapi = await import("@vladmandic/face-api");
    const uri = "/models/face";
    await Promise.all([
      faceapi.nets.ssdMobilenetv1.loadFromUri(uri),
      faceapi.nets.faceLandmark68Net.loadFromUri(uri),
      faceapi.nets.faceRecognitionNet.loadFromUri(uri),
    ]);
    return faceapi;
  })().catch((e) => {
    loading = null;
    throw e;
  });
  return loading;
}

export type DetectedFace = { box: FaceBox; descriptor: Float32Array; score: number };

// Faces smaller than this aren't kept at all: too few pixels to recognise anyone.
const MIN_FACE = 0.04; // share of the image
const MIN_FACE_PX = 24;
/** Faces are read from the photo at this size (the thumbnail is only 320). */
export const FACE_IMAGE_SIDE = 1024;
// A "good" face may start a new person. Smaller, side-on or doubtful faces only join a
// person on a very close match; their embeddings are too noisy to define someone.
const GOOD_PX = 48; // face side in thumbnail pixels (the recognition model wants ~150)
const GOOD_SCORE = 0.75;
const GOOD_FRONTAL = 0.45; // nose-to-eye distance ratio, 1 = looking straight at the camera

type Pt = { x: number; y: number };
const centre = (pts: Pt[]) => ({ x: pts.reduce((s, p) => s + p.x, 0) / pts.length, y: pts.reduce((s, p) => s + p.y, 0) / pts.length });

/** How frontal a face is, from 68-point landmarks: 1 = straight on, near 0 = side profile. */
function frontal(landmarks: { getLeftEye(): Pt[]; getRightEye(): Pt[]; getNose(): Pt[] }) {
  const left = centre(landmarks.getLeftEye());
  const right = centre(landmarks.getRightEye());
  const tip = landmarks.getNose()[3] ?? centre(landmarks.getNose()); // point 30, the nose tip
  const dl = Math.abs(tip.x - left.x);
  const dr = Math.abs(right.x - tip.x);
  return Math.max(dl, dr) > 0 ? Math.min(dl, dr) / Math.max(dl, dr) : 0;
}

export async function detectFaces(img: HTMLImageElement | HTMLCanvasElement): Promise<DetectedFace[]> {
  const faceapi = await loadFaceModels();
  const W = img instanceof HTMLImageElement ? img.naturalWidth : img.width;
  const H = img instanceof HTMLImageElement ? img.naturalHeight : img.height;
  const results = await faceapi
    .detectAllFaces(img, new faceapi.SsdMobilenetv1Options({ minConfidence: 0.5 }))
    .withFaceLandmarks()
    .withFaceDescriptors();
  return results
    .map((r) => {
      const b = r.detection.box;
      const good = Math.min(b.width, b.height) >= GOOD_PX && r.detection.score >= GOOD_SCORE && frontal(r.landmarks) >= GOOD_FRONTAL;
      return {
        box: { x: b.x / W, y: b.y / H, w: b.width / W, h: b.height / H, good },
        descriptor: r.descriptor,
        score: r.detection.score,
      };
    })
    .filter((f) => Math.max(f.box.w, f.box.h) >= MIN_FACE && Math.max(f.box.w * W, f.box.h * H) >= MIN_FACE_PX);
}

/**
 * The photo at FACE_IMAGE_SIDE, turned upright the same way as its thumbnail, so face boxes
 * (fractions of the image) line up with the thumbnail. Null if the browser can't decode it (e.g. HEIC).
 */
export async function faceCanvas(blob: Blob): Promise<HTMLCanvasElement | null> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(blob, { imageOrientation: "from-image" });
  } catch {
    return null;
  }
  try {
    const scale = Math.min(1, FACE_IMAGE_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return canvas;
  } finally {
    bitmap.close();
  }
}

/** Faces saved before the quality check: judge by size and confidence only. */
export function isGoodFace(box: FaceBox, score: number) {
  return box.good ?? (Math.max(box.w, box.h) >= GOOD_PX / 320 && score >= GOOD_SCORE);
}

export function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Couldn't load image"));
    img.src = url;
  });
}

export function encodeDescriptor(d: Float32Array): string {
  const bytes = new Uint8Array(d.buffer, d.byteOffset, d.byteLength);
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

export function decodeDescriptor(b64: string): Float32Array {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Float32Array(bytes.buffer);
}

export function distance(a: Float32Array, b: Float32Array) {
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += (a[i] - b[i]) ** 2;
  return Math.sqrt(sum);
}
