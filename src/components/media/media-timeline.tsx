"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { Archive, ArchiveRestore, ArrowUp, Check, Download, Loader2, Play, Plus, Star, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { api } from "@/lib/api/client";
import { useAppSession } from "@/components/layout/app-session";
import { BarAction, PageHeader } from "@/components/common/page-header";
import { confirmDialog } from "@/components/common/dialogs";
import { useLongPress, useSelection } from "@/components/common/use-selection";
import { Thumb } from "@/components/files/thumb";
import { PreviewDialog } from "@/components/files/preview-dialog";
import { useDownload } from "@/components/files/use-download";
import { deleteItems, plural } from "@/components/files/bulk-actions";
import { AddToAlbumDialog } from "@/components/albums/add-to-album-dialog";
import { MonthScrubber } from "@/components/photos/month-scrubber";
import type { FileDTO, ListFilter } from "@/types";

const localMonth = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;

export function dayLabel(d: Date) {
  const today = new Date();
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return "Today";
  if (d.toDateString() === yesterday.toDateString()) return "Yesterday";
  return d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
}

function monthLabel(month: string) {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(y, m - 1, 1);
  return d.toLocaleDateString(undefined, { month: "long", ...(y !== new Date().getFullYear() ? { year: "numeric" } : {}) });
}

type Day = { key: string; label: string; items: { file: FileDTO; index: number }[] };
type Month = { month: string; days: Day[] };

export type SelectionContext = { files: FileDTO[]; clear: () => void; refresh: () => Promise<void> };

type Props = {
  title: ReactNode;
  above?: ReactNode;
  /** What to list. `sort: "added"` groups by upload day instead of date taken. Keep the object stable. */
  filter: Omit<ListFilter, "before">;
  headerActions?: ReactNode;
  scrubber?: boolean;
  empty: { icon: ReactNode; title: string; body: string; action?: ReactNode };
  /** Extra actions in the selection bar (e.g. "Remove from album"). */
  selectionActions?: (ctx: SelectionContext) => ReactNode;
};

export function MediaTimeline({ title, above, filter, headerActions, scrubber, empty, selectionActions }: Props) {
  const { peer } = useAppSession();
  const queryClient = useQueryClient();
  const [before, setBefore] = useState<string | null>(null); // set when jumping back in time
  const [previewIndex, setPreviewIndex] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [addingToAlbum, setAddingToAlbum] = useState<FileDTO[] | null>(null);
  const { download, downloadMany } = useDownload();
  const sentinel = useRef<HTMLDivElement>(null);
  const pendingScroll = useRef<string | null>(null);
  const byAdded = filter.sort === "added";

  const { data, isLoading, error, fetchNextPage, hasNextPage, isFetchingNextPage } = useInfiniteQuery({
    queryKey: ["gallery", filter, before],
    queryFn: ({ pageParam }) => api.gallery(pageParam, { ...filter, before: before ?? undefined }),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
  });
  const { data: monthData } = useQuery({
    queryKey: ["gallery", "months"],
    queryFn: api.galleryMonths,
    enabled: !!scrubber,
  });

  const files = useMemo(() => data?.pages.flatMap((p) => p.files) ?? [], [data]);
  const ids = useMemo(() => files.map((f) => f.id), [files]);
  const sel = useSelection(ids);
  const selectedFiles = files.filter((f) => sel.selected.has(f.id));

  const months = useMemo(() => {
    const out: Month[] = [];
    files.forEach((file, index) => {
      const d = new Date(byAdded ? file.createdAt : (file.takenAt ?? file.createdAt));
      const month = localMonth(d);
      const key = d.toDateString();
      let m = out[out.length - 1];
      if (m?.month !== month) out.push((m = { month, days: [] }));
      const day = m.days[m.days.length - 1];
      if (day?.key === key) day.items.push({ file, index });
      else m.days.push({ key, label: dayLabel(d), items: [{ file, index }] });
    });
    return out;
  }, [files, byAdded]);

  // Infinite scroll
  useEffect(() => {
    const el = sentinel.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([entry]) => entry.isIntersecting && hasNextPage && !isFetchingNextPage && void fetchNextPage(),
      { rootMargin: "1200px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  // After a jump, scroll once the month is rendered.
  useEffect(() => {
    const target = pendingScroll.current;
    if (!target) return;
    const el = document.getElementById(`m-${target}`);
    if (el) {
      el.scrollIntoView({ block: "start" });
      pendingScroll.current = null;
    }
  }, [months]);

  function jumpTo(month: string) {
    const el = document.getElementById(`m-${month}`);
    if (el) return el.scrollIntoView({ block: "start", behavior: "smooth" });
    // Not loaded yet: restart the timeline at the start of the following month.
    const [y, m] = month.split("-").map(Number);
    pendingScroll.current = month;
    setBefore(new Date(y, m, 1).toISOString());
    window.scrollTo({ top: 0 });
  }

  const refresh = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["gallery"] }),
      queryClient.invalidateQueries({ queryKey: ["folder"] }),
      queryClient.invalidateQueries({ queryKey: ["collections"] }),
      queryClient.invalidateQueries({ queryKey: ["albums"] }),
    ]);
  };

  async function removeSelected() {
    const chosen = selectedFiles;
    const ok = await confirmDialog({
      title: `Move ${plural(chosen.length, "item")} to the Bin?`,
      description: "They disappear from Photos, albums and collections. You can restore them from the Bin for 30 days.",
      action: "Move to Bin",
      destructive: true,
    });
    if (!ok) return;
    setBusy(true);
    try {
      const failed = await deleteItems(peer, { fileIds: chosen.map((f) => f.id) });
      if (failed) toast.error(`${failed} of ${chosen.length} couldn't be moved to the Bin`);
      else toast.success(`Moved ${plural(chosen.length, "item")} to the Bin`);
      sel.clear();
    } catch (e) {
      toast.error("Delete failed", { description: (e as Error).message });
    } finally {
      setBusy(false);
      await refresh();
    }
  }

  const allStarred = selectedFiles.length > 0 && selectedFiles.every((f) => f.starred);
  async function toggleFavourite() {
    const target = !allStarred;
    const chosen = selectedFiles.filter((f) => f.starred !== target);
    setBusy(true);
    try {
      await Promise.all(chosen.map((f) => api.updateFile(f.id, { starred: target })));
      toast.success(target ? `Added ${plural(chosen.length, "item")} to Favourites` : `Removed from Favourites`);
      sel.clear();
    } catch (e) {
      toast.error("Couldn't update Favourites", { description: (e as Error).message });
    } finally {
      setBusy(false);
      await refresh();
    }
  }

  const allArchived = selectedFiles.length > 0 && selectedFiles.every((f) => f.archived);
  async function toggleArchive() {
    const target = !allArchived;
    const chosen = selectedFiles.filter((f) => !!f.archived !== target);
    setBusy(true);
    try {
      await Promise.all(chosen.map((f) => api.updateFile(f.id, { archived: target })));
      toast.success(
        target ? `Archived ${plural(chosen.length, "item")}` : `Unarchived ${plural(chosen.length, "item")}`,
        { description: target ? "Hidden from Photos. Find them in Archive." : "Back on the Photos timeline." },
      );
      sel.clear();
    } catch (e) {
      toast.error("Couldn't update the archive", { description: (e as Error).message });
    } finally {
      setBusy(false);
      await refresh();
    }
  }

  const isEmpty = data && files.length === 0 && !before;

  return (
    <div className="flex">
      <div className="min-w-0 flex-1">
        <PageHeader
          title={title}
          above={above}
          actions={
            <>
              {before && (
                <Button
                  variant="outline"
                  onClick={() => {
                    setBefore(null);
                    window.scrollTo({ top: 0 });
                  }}
                >
                  <ArrowUp /> Newest
                </Button>
              )}
              {headerActions}
            </>
          }
          selection={{
            count: sel.count,
            onClear: sel.clear,
            actions: (
              <>
                {selectionActions?.({ files: selectedFiles, clear: sel.clear, refresh })}
                <BarAction icon={<Plus />} label="Add to album" onClick={() => setAddingToAlbum(selectedFiles)} />
                <BarAction
                  icon={<Star className={allStarred ? "fill-current" : undefined} />}
                  label={allStarred ? "Unfavourite" : "Favourite"}
                  onClick={toggleFavourite}
                  disabled={busy}
                />
                <BarAction
                  icon={allArchived ? <ArchiveRestore /> : <Archive />}
                  label={allArchived ? "Unarchive" : "Archive"}
                  onClick={toggleArchive}
                  disabled={busy}
                />
                <BarAction icon={<Download />} label="Download" onClick={() => void downloadMany(selectedFiles)} />
                <BarAction
                  icon={busy ? <Loader2 className="animate-spin" /> : <Trash2 />}
                  label="Move to Bin"
                  onClick={removeSelected}
                  disabled={busy}
                />
              </>
            ),
          }}
        />

        <div className="px-1 pb-10 md:px-8">
          {isLoading && (
            <p className="flex items-center gap-2 px-3 py-6 text-sm text-muted-foreground" role="status">
              <Loader2 className="size-4 animate-spin" /> Loading…
            </p>
          )}
          {error && <p className="px-3 text-sm text-destructive">{(error as Error).message}</p>}

          {isEmpty && (
            <div className="mx-3 mt-6 flex flex-col items-center gap-4 rounded-2xl border border-dashed px-6 py-16 text-center">
              <span className="text-muted-foreground [&_svg]:size-8">{empty.icon}</span>
              <div className="space-y-1">
                <p className="text-lg font-semibold">{empty.title}</p>
                <p className="max-w-sm text-sm text-muted-foreground">{empty.body}</p>
              </div>
              {empty.action}
            </div>
          )}

          {months.map((m) => (
            <section key={m.month} id={`m-${m.month}`} data-month={m.month} className="scroll-mt-20 md:scroll-mt-24">
              <h2 className="px-3 pt-6 pb-1 text-lg font-semibold tracking-[-0.01em] md:px-0">{monthLabel(m.month)}</h2>
              {m.days.map((day) => (
                <div key={day.key} className="pb-3">
                  <h3 className="px-3 py-2 text-sm text-muted-foreground md:px-0">
                    {byAdded ? `Added ${day.label === "Today" || day.label === "Yesterday" ? day.label.toLowerCase() : `on ${day.label}`}` : day.label}
                    {byAdded && <span> · {plural(day.items.length, "item")}</span>}
                  </h3>
                  <div className="grid grid-cols-3 gap-0.5 sm:grid-cols-4 md:grid-cols-5 md:gap-1 lg:grid-cols-6 xl:grid-cols-8">
                    {day.items.map(({ file, index }) => (
                      <MediaTile
                        key={file.id}
                        file={file}
                        selected={sel.selected.has(file.id)}
                        selecting={sel.selecting}
                        onToggle={(range) => sel.toggle(file.id, { range })}
                        onOpen={() => setPreviewIndex(index)}
                        onStar={async (starred) => {
                          try {
                            await api.updateFile(file.id, { starred });
                            toast.success(starred ? "Added to Favourites" : "Removed from Favourites");
                          } catch (e) {
                            toast.error("Couldn't update Favourites", { description: (e as Error).message });
                          }
                          await refresh();
                        }}
                      />
                    ))}
                  </div>
                </div>
              ))}
            </section>
          ))}

          <div ref={sentinel} className="h-10" />
          {isFetchingNextPage && (
            <div className="flex justify-center pb-6">
              <Loader2 className="size-5 animate-spin text-muted-foreground" />
            </div>
          )}
        </div>
      </div>

      {scrubber && monthData && monthData.months.length > 1 && (
        <MonthScrubber months={monthData.months} loaded={months.map((m) => m.month)} onJump={jumpTo} />
      )}

      {previewIndex !== null && files[previewIndex] && (
        <PreviewDialog
          files={files}
          index={previewIndex}
          onIndexChange={(i) => {
            setPreviewIndex(i);
            if (i >= files.length - 3 && hasNextPage && !isFetchingNextPage) void fetchNextPage();
          }}
          onClose={() => setPreviewIndex(null)}
          onDownload={download}
        />
      )}

      {addingToAlbum && (
        <AddToAlbumDialog
          files={addingToAlbum}
          onDone={() => {
            sel.clear();
            void refresh();
          }}
          onClose={() => setAddingToAlbum(null)}
        />
      )}
    </div>
  );
}

export function MediaTile({
  file,
  selected,
  selecting,
  onToggle,
  onOpen,
  onStar,
}: {
  file: FileDTO;
  selected: boolean;
  selecting: boolean;
  onToggle: (range: boolean) => void;
  onOpen: () => void;
  onStar?: (starred: boolean) => Promise<void>;
}) {
  const press = useLongPress(() => onToggle(false));
  const isVideo = file.mimeType.startsWith("video/");
  // Optimistic: flip at once, fall back to the server value once it's refreshed.
  const [pending, setPending] = useState<boolean | null>(null);
  const starred = pending ?? file.starred;

  return (
    <div className={cn("group relative aspect-square", selected && "bg-accent")}>
      <button
        type="button"
        className={cn(
          "absolute inset-0 overflow-hidden transition-[inset,border-radius] duration-150",
          selected && "inset-[9%] rounded-lg",
        )}
        onClick={(e) => {
          if (press.consumeClick()) return;
          if (selecting || e.shiftKey) onToggle(e.shiftKey);
          else onOpen();
        }}
        {...press.handlers}
        aria-label={`${isVideo ? "Video" : "Photo"}: ${file.name}`}
        aria-pressed={selecting ? selected : undefined}
      >
        <Thumb file={file} className="size-full" iconClassName="size-6" />
        {isVideo && (
          <span className="absolute right-1.5 bottom-1.5 flex items-center rounded-full bg-black/55 p-1 text-white">
            <Play className="size-3 fill-white" />
          </span>
        )}
      </button>
      {/* Favourite star: on hover, and always when the item is a favourite */}
      {onStar && !selecting && (
        <button
          type="button"
          onClick={async () => {
            const next = !starred;
            setPending(next);
            await onStar(next);
            setPending(null);
          }}
          aria-label={starred ? `Remove ${file.name} from Favourites` : `Add ${file.name} to Favourites`}
          aria-pressed={starred}
          title={starred ? "Remove from Favourites" : "Add to Favourites"}
          className={cn(
            "absolute top-1 right-1 flex size-9 items-center justify-center rounded-full transition-opacity focus-visible:opacity-100",
            starred ? "opacity-100" : "opacity-0 group-hover:opacity-100 pointer-coarse:hidden",
          )}
        >
          <Star
            className={cn(
              "size-5 drop-shadow-[0_1px_2px_rgba(0,0,0,0.6)] transition-transform active:scale-90",
              starred ? "fill-amber-400 text-amber-400" : "text-white",
            )}
            strokeWidth={2.25}
          />
        </button>
      )}
      {/* Check circle: on hover (pointer devices) or whenever something is selected */}
      <button
        type="button"
        onClick={(e) => onToggle(e.shiftKey)}
        aria-label={selected ? `Deselect ${file.name}` : `Select ${file.name}`}
        className={cn(
          "absolute top-1 left-1 flex size-9 items-center justify-center rounded-full transition-opacity focus-visible:opacity-100",
          selecting || selected ? "opacity-100" : "opacity-0 group-hover:opacity-100 pointer-coarse:hidden",
        )}
      >
        <span
          className={cn(
            "flex size-6 items-center justify-center rounded-full border-2 shadow-sm",
            selected ? "border-primary bg-primary text-primary-foreground" : "border-white bg-black/20 text-transparent",
          )}
        >
          <Check className="size-3.5" strokeWidth={3} />
        </span>
      </button>
    </div>
  );
}
