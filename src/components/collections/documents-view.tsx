"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Download, FileText, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api/client";
import { PageHeader } from "@/components/common/page-header";
import { Thumb } from "@/components/files/thumb";
import { PreviewDialog } from "@/components/files/preview-dialog";
import { useDownload } from "@/components/files/use-download";
import { fileKind, formatBytes, formatDate } from "@/lib/format";

const FILTER = { kind: "documents", sort: "added" } as const;

/** PDFs, office files, archives… everything that isn't a photo, video or audio (Vault excluded). */
export function DocumentsView() {
  const { data, isLoading, error, fetchNextPage, hasNextPage, isFetchingNextPage } = useInfiniteQuery({
    queryKey: ["gallery", FILTER, null],
    queryFn: ({ pageParam }) => api.gallery(pageParam, FILTER),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
  });
  const files = useMemo(() => data?.pages.flatMap((p) => p.files) ?? [], [data]);
  const previewable = useMemo(() => files.filter((f) => fileKind(f.mimeType) === "pdf"), [files]);
  const [previewIndex, setPreviewIndex] = useState<number | null>(null);
  const { download, progress } = useDownload();
  const sentinel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = sentinel.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([entry]) => entry.isIntersecting && hasNextPage && !isFetchingNextPage && void fetchNextPage(),
      { rootMargin: "600px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  return (
    <div>
      <PageHeader title="Documents" />
      <div className="px-2 pb-10 md:px-8">
        {isLoading && (
          <p className="flex items-center gap-2 px-2 py-6 text-sm text-muted-foreground" role="status">
            <Loader2 className="size-4 animate-spin" /> Loading…
          </p>
        )}
        {error && <p className="px-2 text-sm text-destructive">{(error as Error).message}</p>}
        {data && files.length === 0 && (
          <div className="mx-2 mt-4 flex flex-col items-center gap-4 rounded-2xl border border-dashed px-6 py-16 text-center">
            <FileText className="size-8 text-muted-foreground" />
            <div className="space-y-1">
              <p className="text-lg font-semibold">No documents yet</p>
              <p className="max-w-sm text-sm text-muted-foreground">
                PDFs, office files and other documents you upload in Files are listed here. Locked Folder documents stay in the Locked Folder.
              </p>
            </div>
            <Button nativeButton={false} render={<Link href="/files" />}>
              Go to Files
            </Button>
          </div>
        )}
        {files.length > 0 && (
          <ul className="overflow-hidden rounded-2xl border bg-card">
            {files.map((f) => {
              const pdfIndex = previewable.findIndex((p) => p.id === f.id);
              const dl = progress[f.id];
              return (
                <li key={f.id} className="flex items-center gap-3 border-b px-3 last:border-b-0 hover:bg-muted/60">
                  <button
                    type="button"
                    className="flex min-w-0 flex-1 items-center gap-3 py-2.5 text-left"
                    onClick={() => (pdfIndex >= 0 ? setPreviewIndex(pdfIndex) : void download(f))}
                  >
                    <Thumb file={f} className="size-10 shrink-0 rounded-lg" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[0.95rem]">{f.name}</span>
                      <span className="block text-xs text-muted-foreground">
                        {formatBytes(f.size)} · added {formatDate(f.createdAt)}
                      </span>
                    </span>
                  </button>
                  {dl !== undefined ? (
                    <span className="w-10 text-center text-xs font-semibold text-primary tabular-nums">{Math.round(dl * 100)}%</span>
                  ) : (
                    <Button size="icon-sm" variant="ghost" onClick={() => void download(f)} aria-label={`Download ${f.name}`}>
                      <Download />
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        <div ref={sentinel} className="h-10" />
        {isFetchingNextPage && <Loader2 className="mx-auto size-5 animate-spin text-muted-foreground" />}
      </div>
      {previewIndex !== null && previewable[previewIndex] && (
        <PreviewDialog
          files={previewable}
          index={previewIndex}
          onIndexChange={setPreviewIndex}
          onClose={() => setPreviewIndex(null)}
          onDownload={download}
        />
      )}
    </div>
  );
}
