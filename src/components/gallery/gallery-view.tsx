"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Images, Loader2, Play } from "lucide-react";
import { api } from "@/lib/api/client";
import { Thumb } from "@/components/files/thumb";
import { PreviewDialog } from "@/components/files/preview-dialog";
import { useDownload } from "@/components/files/use-download";
import type { FileDTO } from "@/types";

function dayKey(iso: string) {
  const d = new Date(iso);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

function dayLabel(iso: string) {
  const d = new Date(iso);
  const today = new Date();
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return "Today";
  if (d.toDateString() === yesterday.toDateString()) return "Yesterday";
  return d.toLocaleDateString(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
    ...(d.getFullYear() !== today.getFullYear() ? { year: "numeric" } : {}),
  });
}

export function GalleryView() {
  const { data, isLoading, error, fetchNextPage, hasNextPage, isFetchingNextPage } = useInfiniteQuery({
    queryKey: ["gallery"],
    queryFn: ({ pageParam }) => api.gallery(pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
  });
  const [previewIndex, setPreviewIndex] = useState<number | null>(null);
  const { download } = useDownload();
  const sentinel = useRef<HTMLDivElement>(null);

  const files = useMemo(() => data?.pages.flatMap((p) => p.files) ?? [], [data]);

  const groups = useMemo(() => {
    const out: { key: string; label: string; items: { file: FileDTO; index: number }[] }[] = [];
    files.forEach((file, index) => {
      const when = file.takenAt ?? file.createdAt;
      const key = dayKey(when);
      const last = out[out.length - 1];
      if (last?.key === key) last.items.push({ file, index });
      else out.push({ key, label: dayLabel(when), items: [{ file, index }] });
    });
    return out;
  }, [files]);

  // Infinite scroll
  useEffect(() => {
    const el = sentinel.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([entry]) => entry.isIntersecting && hasNextPage && !isFetchingNextPage && void fetchNextPage(),
      { rootMargin: "800px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  return (
    <div className="p-2 md:p-6">
      <h1 className="px-2 pb-3 text-lg font-semibold md:px-0">Gallery</h1>

      {isLoading && (
        <div className="flex items-center gap-2 px-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> Loading…
        </div>
      )}
      {error && <p className="px-2 text-sm text-destructive">{(error as Error).message}</p>}

      {data && files.length === 0 && (
        <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed p-10 text-center text-sm text-muted-foreground">
          <Images className="size-6" />
          No photos or videos yet. Upload some from Files.
        </div>
      )}

      <div className="space-y-5">
        {groups.map((g) => (
          <section key={g.key}>
            <h2 className="sticky top-0 z-10 bg-background/90 px-2 py-1.5 text-sm font-medium backdrop-blur md:px-0">{g.label}</h2>
            <div className="grid grid-cols-3 gap-0.5 sm:grid-cols-4 md:grid-cols-5 md:gap-1 lg:grid-cols-6 xl:grid-cols-8">
              {g.items.map(({ file, index }) => (
                <button
                  key={file.id}
                  className="group relative aspect-square overflow-hidden focus-visible:outline-2 focus-visible:outline-primary"
                  onClick={() => setPreviewIndex(index)}
                  aria-label={file.name}
                >
                  <Thumb file={file} className="size-full transition-transform group-hover:scale-105" iconClassName="size-6" />
                  {file.mimeType.startsWith("video/") && (
                    <span className="absolute right-1 bottom-1 rounded-full bg-black/60 p-1 text-white">
                      <Play className="size-3 fill-white" />
                    </span>
                  )}
                </button>
              ))}
            </div>
          </section>
        ))}
      </div>

      <div ref={sentinel} className="h-10" />
      {isFetchingNextPage && (
        <div className="flex justify-center pb-6">
          <Loader2 className="size-5 animate-spin text-muted-foreground" />
        </div>
      )}

      {previewIndex !== null && files[previewIndex] && (
        <PreviewDialog
          files={files}
          index={previewIndex}
          onIndexChange={(i) => {
            setPreviewIndex(i);
            // Load more when the lightbox nears the end of what's loaded.
            if (i >= files.length - 3 && hasNextPage && !isFetchingNextPage) void fetchNextPage();
          }}
          onClose={() => setPreviewIndex(null)}
          onDownload={download}
        />
      )}
    </div>
  );
}
