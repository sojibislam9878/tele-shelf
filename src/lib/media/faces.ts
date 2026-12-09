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

// Faces smaller than this share of the thumbnail give unreliable embeddings.
const MIN_FACE = 0.07;

export async function detectFaces(img: HTMLImageElement): Promise<DetectedFace[]> {
  const faceapi = await loadFaceModels();
  const W = img.naturalWidth;
  const H = img.naturalHeight;
  const results = await faceapi
    .detectAllFaces(img, new faceapi.SsdMobilenetv1Options({ minConfidence: 0.6 }))
    .withFaceLandmarks()
    .withFaceDescriptors();
  return results
    .map((r) => {
      const b = r.detection.box;
      return {
        box: { x: b.x / W, y: b.y / H, w: b.width / W, h: b.height / H },
        descriptor: r.descriptor,
        score: r.detection.score,
      };
    })
    .filter((f) => Math.max(f.box.w, f.box.h) >= MIN_FACE);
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
