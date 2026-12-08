"use client";

// Client-side thumbnails (FR-G2): ~320px WebP for images and videos.
const MAX_SIDE = 320;
const QUALITY = 0.75;

export type Thumbnail = { blob: Blob; width: number; height: number };

async function canvasToWebp(source: CanvasImageSource, srcW: number, srcH: number): Promise<Blob> {
  const scale = Math.min(1, MAX_SIDE / Math.max(srcW, srcH));
  const w = Math.max(1, Math.round(srcW * scale));
  const h = Math.max(1, Math.round(srcH * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas unavailable");
  ctx.drawImage(source, 0, 0, w, h);
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/webp", QUALITY));
  if (!blob) throw new Error("Could not encode thumbnail");
  return blob;
}

async function imageThumbnail(file: Blob): Promise<Thumbnail> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    return { blob: await canvasToWebp(bitmap, bitmap.width, bitmap.height), width: bitmap.width, height: bitmap.height };
  } finally {
    bitmap.close();
  }
}

async function videoThumbnail(file: Blob): Promise<Thumbnail> {
  const url = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "metadata";
  video.src = url;
  try {
    await new Promise<void>((resolve, reject) => {
      video.onloadedmetadata = () => resolve();
      video.onerror = () => reject(new Error("Unsupported video"));
      setTimeout(() => reject(new Error("Video metadata timeout")), 15_000);
    });
    // Seek a little in, so we don't capture a black first frame.
    const target = Math.min(1, (video.duration || 0) / 10);
    await new Promise<void>((resolve, reject) => {
      video.onseeked = () => resolve();
      video.onerror = () => reject(new Error("Video seek failed"));
      setTimeout(() => reject(new Error("Video seek timeout")), 15_000);
      video.currentTime = target;
    });
    const { videoWidth: w, videoHeight: h } = video;
    if (!w || !h) throw new Error("Video has no frames");
    return { blob: await canvasToWebp(video, w, h), width: w, height: h };
  } finally {
    video.removeAttribute("src");
    video.load();
    URL.revokeObjectURL(url);
  }
}

/** Returns null for types we can't thumbnail (e.g. HEIC in most browsers). */
export async function makeThumbnail(file: Blob, mimeType: string): Promise<Thumbnail | null> {
  try {
    if (mimeType.startsWith("image/")) return await imageThumbnail(file);
    if (mimeType.startsWith("video/")) return await videoThumbnail(file);
  } catch {
    /* unsupported or corrupt media: no thumbnail */
  }
  return null;
}

export function canThumbnail(mimeType: string) {
  return mimeType.startsWith("image/") || mimeType.startsWith("video/");
}
