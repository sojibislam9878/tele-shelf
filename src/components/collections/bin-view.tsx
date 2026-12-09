"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, RotateCcw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api/client";
import { useAppSession } from "@/components/layout/app-session";
import { BarAction, PageHeader } from "@/components/common/page-header";
import { confirmDialog } from "@/components/common/dialogs";
import { useSelection } from "@/components/common/use-selection";
import { MediaTile } from "@/components/media/media-timeline";
import { PreviewDialog } from "@/components/files/preview-dialog";
import { plural } from "@/components/files/bulk-actions";
import { fileKind } from "@/lib/format";
import { purgeBin } from "@/lib/files/bin";
import type { FileDTO } from "@/types";

function daysLeft(deletedAt: string, retention: number) {
  const left = retention - Math.floor((Date.now() - new Date(deletedAt).getTime()) / 86_400_000);
  return Math.max(0, left);
}

export function BinView() {
  const { peer } = useAppSession();
  const queryClient = useQueryClient();
  const { data, isLoading, error, fetchNextPage, hasNextPage, isFetchingNextPage } = useInfiniteQuery({
    queryKey: ["bin"],
    queryFn: ({ pageParam }) => api.bin(pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
  });
  const files = useMemo(() => data?.pages.flatMap((p) => p.files) ?? [], [data]);
  const total = data?.pages[0]?.total ?? 0;
  const retention = data?.pages[0]?.retentionDays ?? 30;
  const ids = useMemo(() => files.map((f) => f.id), [files]);
  const sel = useSelection(ids);
  const selected = files.filter((f) => sel.selected.has(f.id));
  const previewable = useMemo(() => files.filter((f) => fileKind(f.mimeType) !== "other"), [files]);
  const [previewIndex, setPreviewIndex] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const sentinel = useRef<HTMLDivElement>(null);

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

  const refresh = () =>
    Promise.all(
      ["bin", "gallery", "folder", "collections", "albums", "places", "people"].map((k) =>
        queryClient.invalidateQueries({ queryKey: [k] }),
      ),
    );

  async function restore(list: FileDTO[]) {
    setBusy(true);
    try {
      const { restored } = await api.restoreFromBin(list.map((f) => f.id));
      toast.success(`Restored ${plural(restored, "item")}`, { description: "Back where they were, or in Files if their folder was deleted." });
      sel.clear();
    } catch (e) {
      toast.error("Couldn't restore", { description: (e as Error).message });
    } finally {
      setBusy(false);
      await refresh();
    }
  }

  async function deleteForever(what: { fileIds: string[] } | { all: true }, count: number) {
    const ok = await confirmDialog({
      title: "all" in what ? "Empty the Bin?" : `Delete ${plural(count, "item")} forever?`,
      description: "They're deleted from your Telegram storage channel too. This can't be undone.",
      action: "all" in what ? "Empty Bin" : "Delete forever",
      destructive: true,
    });
    if (!ok) return;
    setBusy(true);
    try {
      const purged = await purgeBin(peer, what);
      toast.success(`Deleted ${plural(purged, "item")} forever`);
      sel.clear();
    } catch (e) {
      toast.error("Couldn't delete", { description: (e as Error).message });
    } finally {
      setBusy(false);
      await refresh();
    }
  }

  return (
    <div>
      <PageHeader
        title="Bin"
        actions={
          total > 0 && (
            <Button variant="outline" onClick={() => void deleteForever({ all: true }, total)} disabled={busy}>
              <Trash2 /> <span className="hidden sm:inline">Empty Bin</span>
            </Button>
          )
        }
        selection={{
          count: sel.count,
          onClear: sel.clear,
          actions: (
            <>
              <BarAction icon={<RotateCcw />} label="Restore" onClick={() => void restore(selected)} disabled={busy} />
              <BarAction
                icon={busy ? <Loader2 className="animate-spin" /> : <Trash2 />}
                label="Delete forever"
                onClick={() => void deleteForever({ fileIds: selected.map((f) => f.id) }, selected.length)}
                disabled={busy}
              />
            </>
          ),
        }}
      />
      <div className="px-1 pb-10 md:px-8">
        <p className="px-3 pb-4 text-sm text-muted-foreground md:px-0">
          Items in the Bin are deleted forever after {retention} days. Locked Folder items skip the Bin.
        </p>
        {isLoading && (
          <p className="flex items-center gap-2 px-3 text-sm text-muted-foreground" role="status">
            <Loader2 className="size-4 animate-spin" /> Loading…
          </p>
        )}
        {error && <p className="px-3 text-sm text-destructive">{(error as Error).message}</p>}
        {data && files.length === 0 && (
          <div className="mx-3 flex flex-col items-center gap-4 rounded-2xl border border-dashed px-6 py-16 text-center">
            <Trash2 className="size-8 text-muted-foreground" />
            <div className="space-y-1">
              <p className="text-lg font-semibold">The Bin is empty</p>
              <p className="max-w-sm text-sm text-muted-foreground">Things you delete wait here for {retention} days, in case you change your mind.</p>
            </div>
          </div>
        )}
        <div className="grid grid-cols-3 gap-0.5 sm:grid-cols-4 md:grid-cols-5 md:gap-1 lg:grid-cols-6 xl:grid-cols-8">
          {files.map((f) => (
            <div key={f.id} className="relative">
              <MediaTile
                file={f}
                selected={sel.selected.has(f.id)}
                selecting={sel.selecting}
                onToggle={(range) => sel.toggle(f.id, { range })}
                onOpen={() => {
                  const i = previewable.findIndex((p) => p.id === f.id);
                  if (i >= 0) setPreviewIndex(i);
                  else sel.toggle(f.id);
                }}
              />
              <span className="pointer-events-none absolute right-1 bottom-1 rounded-full bg-black/60 px-2 py-0.5 text-[0.7rem] text-white">
                {daysLeft(f.deletedAt!, retention)} days
              </span>
            </div>
          ))}
        </div>
        <div ref={sentinel} className="h-10" />
        {isFetchingNextPage && <Loader2 className="mx-auto size-5 animate-spin text-muted-foreground" />}
      </div>
      {previewIndex !== null && previewable[previewIndex] && (
        <PreviewDialog files={previewable} index={previewIndex} onIndexChange={setPreviewIndex} onClose={() => setPreviewIndex(null)} />
      )}
    </div>
  );
}
