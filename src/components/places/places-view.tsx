"use client";

import { useEffect, useMemo } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, Loader2, MapPin } from "lucide-react";
import { api } from "@/lib/api/client";
import { PageHeader } from "@/components/common/page-header";
import { MediaTimeline } from "@/components/media/media-timeline";
import { CARD_GRID, CoverCard } from "@/components/media/cover-card";
import { plural } from "@/components/files/bulk-actions";
import { placeScan } from "@/lib/media/place-scan";
import type { PlaceDTO } from "@/types";

export function PlacesView() {
  const params = useSearchParams();
  const country = params.get("country");
  const city = params.get("city");
  return country ? <PlaceDetail key={`${country}|${city}`} country={country} city={city} /> : <PlaceList />;
}

const placeHref = (p: { country: string; city: string | null }) =>
  `/places?country=${encodeURIComponent(p.country)}${p.city ? `&city=${encodeURIComponent(p.city)}` : ""}`;

function PlaceList() {
  const { data, isLoading, error } = useQuery({ queryKey: ["places"], queryFn: api.places });
  const scan = placeScan.useScan();

  // Read locations of older photos in the background.
  useEffect(() => {
    void placeScan.start();
  }, []);

  // Group cities under their country, biggest countries first.
  const countries = useMemo(() => {
    const map = new Map<string, PlaceDTO[]>();
    for (const p of data?.places ?? []) map.set(p.country, [...(map.get(p.country) ?? []), p]);
    return [...map.entries()].sort((a, b) => sum(b[1]) - sum(a[1]));
  }, [data]);

  return (
    <div>
      <PageHeader title="Places" />
      <div className="space-y-8 px-4 pb-10 md:px-8">
        {scan.running && (scan.remaining ?? 0) > 0 && (
          <p className="flex items-center gap-2 rounded-xl bg-accent px-4 py-3 text-sm text-accent-foreground" role="status">
            <Loader2 className="size-4 shrink-0 animate-spin" />
            Finding where {plural(scan.remaining!, "photo")} were taken. This runs on your device; only the start of each
            photo is downloaded.
          </p>
        )}
        {scan.error && <p className="text-sm text-destructive">Location scan stopped: {scan.error}</p>}
        {isLoading && (
          <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
            <Loader2 className="size-4 animate-spin" /> Loading places…
          </p>
        )}
        {error && <p className="text-sm text-destructive">{(error as Error).message}</p>}
        {data && data.places.length === 0 && !scan.running && (
          <div className="flex flex-col items-center gap-4 rounded-2xl border border-dashed px-6 py-16 text-center">
            <MapPin className="size-8 text-muted-foreground" />
            <div className="space-y-1">
              <p className="text-lg font-semibold">No places yet</p>
              <p className="max-w-sm text-sm text-muted-foreground">
                Photos with location data (most phone cameras add it) are grouped by city here. Place names are looked up on
                your device; coordinates aren&apos;t sent to any map service.
              </p>
            </div>
          </div>
        )}
        {countries.map(([country, cities]) => (
          <section key={country}>
            <h2 className="pb-3 text-lg font-semibold tracking-[-0.01em]">
              {country} <span className="text-sm font-normal text-muted-foreground">· {plural(sum(cities), "item")}</span>
            </h2>
            <div className={CARD_GRID}>
              {cities.map((p) => (
                <CoverCard
                  key={`${p.country}|${p.city}`}
                  href={placeHref(p)}
                  cover={p.cover}
                  fallback={<MapPin />}
                  title={p.city ?? p.country}
                  subtitle={plural(p.count, "item")}
                />
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}

const sum = (list: PlaceDTO[]) => list.reduce((n, p) => n + p.count, 0);

function PlaceDetail({ country, city }: { country: string; city: string | null }) {
  const filter = useMemo(() => ({ country, ...(city ? { city } : {}) }), [country, city]);
  return (
    <MediaTimeline
      title={city ?? country}
      above={
        <Link href="/places" className="-ml-1 inline-flex items-center gap-0.5 rounded-full px-1 py-0.5 text-sm text-muted-foreground hover:text-foreground">
          <ChevronLeft className="size-3.5" /> Places{city ? ` · ${country}` : ""}
        </Link>
      }
      filter={filter}
      empty={{ icon: <MapPin />, title: "Nothing here anymore", body: "The photos from this place were deleted or moved." }}
    />
  );
}
