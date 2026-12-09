"use client";

// Reverse geocoding that runs entirely in the browser (offline dataset):
// coordinates never leave the device.
export type Place = { city: string | null; country: string | null };

export async function placeFor(latitude: number, longitude: number): Promise<Place> {
  try {
    const { getNearestCity } = await import("offline-geocode-city");
    const r = getNearestCity(latitude, longitude);
    return { city: r.cityName || null, country: r.countryName || null };
  } catch {
    return { city: null, country: null };
  }
}
