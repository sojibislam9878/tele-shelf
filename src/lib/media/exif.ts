"use client";

export type ExifInfo = { takenAt: Date | null; latitude: number | null; longitude: number | null };

/** Capture date and GPS position from EXIF (photos). Missing values are null. */
export async function readExif(file: Blob, mimeType: string): Promise<ExifInfo> {
  const none = { takenAt: null, latitude: null, longitude: null };
  if (!mimeType.startsWith("image/")) return none;
  try {
    const exifr = (await import("exifr")).default;
    const data = await exifr.parse(file, { pick: ["DateTimeOriginal", "CreateDate", "GPSLatitude", "GPSLongitude", "GPSLatitudeRef", "GPSLongitudeRef"], gps: true });
    const d: unknown = data?.DateTimeOriginal ?? data?.CreateDate;
    const lat = typeof data?.latitude === "number" && Number.isFinite(data.latitude) ? data.latitude : null;
    const lng = typeof data?.longitude === "number" && Number.isFinite(data.longitude) ? data.longitude : null;
    // (0, 0) is what some apps write when there is no fix.
    const hasGps = lat !== null && lng !== null && !(lat === 0 && lng === 0);
    return {
      takenAt: d instanceof Date && !Number.isNaN(d.getTime()) ? d : null,
      latitude: hasGps ? lat : null,
      longitude: hasGps ? lng : null,
    };
  } catch {
    return none;
  }
}

/** Capture date from EXIF (photos), or null. */
export async function exifTakenAt(file: Blob, mimeType: string): Promise<Date | null> {
  return (await readExif(file, mimeType)).takenAt;
}
