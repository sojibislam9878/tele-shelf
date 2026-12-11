"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ChevronRight,
  Download,
  FileUp,
  Folder,
  FolderInput,
  FolderPlus,
  FolderUp,
  LayoutGrid,
  List,
  Loader2,
  MoreVertical,
  Pencil,
  Star,
  Trash2,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { folderColor } from "@/lib/colors";
import { api, type Space } from "@/lib/api/client";
import { useAppSession } from "@/components/layout/app-session";
import { BarAction, PageHeader } from "@/components/common/page-header";
import { confirmDialog, nameDialog } from "@/components/common/dialogs";
import { useLongPress, useSelection } from "@/components/common/use-selection";
import { fileKind, formatBytes, formatDate } from "@/lib/format";
import { fromDataTransfer, fromDirectoryInput } from "@/lib/files/collect";
import { useUploads } from "@/stores/uploads";
import { touchVault, vaultKeys } from "@/stores/vault";
import { decryptName, encryptName } from "@/lib/crypto/file-crypto";
import type { FileDTO, FolderContents, FolderDTO } from "@/types";
import { PreviewDialog } from "./preview-dialog";
import { MoveDialog } from "./move-dialog";
import { Thumb } from "./thumb";
import { useDownload } from "./use-download";
import { deleteItems, plural } from "./bulk-actions";

type View = "list" | "grid";
type Entry = { kind: "folder"; item: FolderDTO } | { kind: "file"; item: FileDTO };

/** Vault names are encrypted at rest; decrypt a folder listing for display. */
async function decryptContents(data: FolderContents): Promise<FolderContents> {
  const keys = vaultKeys();
  const dec = (n: string) => decryptName(keys, n).catch(() => "(unreadable name)");
  const [breadcrumbs, folders, files] = await Promise.all([
    Promise.all(data.breadcrumbs.map(async (b) => ({ ...b, name: await dec(b.name) }))),
    Promise.all(data.folders.map(async (f) => ({ ...f, name: await dec(f.name) }))),
    Promise.all(data.files.map(async (f) => ({ ...f, name: await dec(f.name) }))),
  ]);
  return {
    breadcrumbs,
    folders: folders.sort((a, b) => a.name.localeCompare(b.name)),
    files: files.sort((a, b) => a.name.localeCompare(b.name)),
  };
}

function useViewPreference(): [View, (v: View) => void] {
  const [view, setView] = useState<View>("list");
  useEffect(() => {
    const saved = localStorage.getItem("ts:view");
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read once after mount (no SSR access to localStorage)
    if (saved === "grid" || saved === "list") setView(saved);
  }, []);
  return [
    view,
    (v) => {
      localStorage.setItem("ts:view", v);
      setView(v);
    },
  ];
}

const noSubscribe = () => () => {};

export function FileBrowser({ space = "files", extraActions }: { space?: Space; extraActions?: React.ReactNode }) {
  const folderId = useSearchParams().get("f");
  const vault = space === "vault";
  const base = vault ? "/vault" : "/files";
  const rootLabel = vault ? "Locked Folder" : "Files";
  // Names sent to the server: encrypted in the vault.
  const storeName = (name: string) => (vault ? encryptName(vaultKeys(), name) : Promise.resolve(name));
  const { peer } = useAppSession();
  const queryClient = useQueryClient();
  const addUploads = useUploads((s) => s.add);
  const fileInput = useRef<HTMLInputElement>(null);
  const folderInput = useRef<HTMLInputElement>(null);
  // Phone browsers (and the Android app) have no "pick a folder" picker.
  const canPickFolders = useSyncExternalStore(noSubscribe, () => !/Android|iPhone|iPad|iPod/i.test(navigator.userAgent), () => true);
  const [view, setView] = useViewPreference();
  const [dragging, setDragging] = useState(false);
  const [previewIndex, setPreviewIndex] = useState<number | null>(null);
  const [moving, setMoving] = useState<Entry[] | null>(null);
  const [busy, setBusy] = useState(false);
  const { download, downloadMany, progress } = useDownload();

  const key = ["folder", space, folderId];
  const { data, isLoading, error } = useQuery({
    queryKey: key,
    queryFn: async () => {
      const contents = await api.folder(folderId, space);
      return vault ? decryptContents(contents) : contents;
    },
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey: key });
  const refreshAll = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ["folder", space] }),
      queryClient.invalidateQueries({ queryKey: ["folders-all", space] }),
      queryClient.invalidateQueries({ queryKey: ["gallery"] }),
    ]);

  const entries = useMemo<Entry[]>(
    () => [
      ...(data?.folders ?? []).map((item) => ({ kind: "folder" as const, item })),
      ...(data?.files ?? []).map((item) => ({ kind: "file" as const, item })),
    ],
    [data],
  );
  const ids = useMemo(() => entries.map((e) => e.item.id), [entries]);
  const sel = useSelection(ids);
  const selectedEntries = entries.filter((e) => sel.selected.has(e.item.id));
  const selectedFiles = selectedEntries.flatMap((e) => (e.kind === "file" ? [e.item] : []));
  const previewable = useMemo(() => (data?.files ?? []).filter((f) => fileKind(f.mimeType) !== "other"), [data]);
  const title = data?.breadcrumbs.at(-1)?.name ?? (folderId ? "…" : rootLabel);

  // ── actions ───────────────────────────────────────────────────────────────

  async function attempt(label: string, fn: () => Promise<unknown>) {
    try {
      if (vault) touchVault();
      await fn();
    } catch (e) {
      toast.error(label, { description: (e as Error).message });
    }
  }

  async function newFolder() {
    const name = await nameDialog({ title: "New folder", label: "Folder name", action: "Create" });
    if (!name) return;
    await attempt("Couldn't create the folder", async () => {
      await api.createFolder(await storeName(name), folderId, space);
      await refreshAll();
    });
  }

  async function rename(entry: Entry) {
    const name = await nameDialog({
      title: entry.kind === "folder" ? "Rename folder" : "Rename file",
      label: "Name",
      initial: entry.item.name,
      action: "Rename",
    });
    if (!name) return;
    await attempt("Couldn't rename", async () => {
      const stored = await storeName(name);
      if (entry.kind === "folder") await api.updateFolder(entry.item.id, { name: stored });
      else await api.updateFile(entry.item.id, { name: stored });
      await refreshAll();
      toast.success(`Renamed to ${name}`);
    });
  }

  async function toggleStar(f: FileDTO) {
    await attempt("Couldn't update the star", async () => {
      await api.updateFile(f.id, { starred: !f.starred });
      await refresh();
    });
  }

  async function remove(list: Entry[]) {
    if (!list.length) return;
    const folders = list.filter((e) => e.kind === "folder");
    const what = list.length === 1 ? `“${list[0].item.name}”` : plural(list.length, "item");
    // Files go to the Bin (restorable for 30 days); the Vault deletes for good.
    const ok = await confirmDialog(
      vault
        ? {
            title: `Delete ${what} forever?`,
            description: `${folders.length ? "Folders are deleted with everything inside them. " : ""}Locked Folder items skip the Bin: they're deleted from your Telegram storage channel right away and can't be restored.`,
            action: "Delete forever",
            destructive: true,
          }
        : {
            title: `Move ${what} to the Bin?`,
            description: `${folders.length ? "Folders are removed; the files inside them go to the Bin. " : ""}You can restore them from the Bin for 30 days.`,
            action: "Move to Bin",
            destructive: true,
          },
    );
    if (!ok) return;
    setBusy(true);
    try {
      const failed = await deleteItems(peer, {
        folderIds: folders.map((e) => e.item.id),
        fileIds: list.filter((e) => e.kind === "file").map((e) => e.item.id),
      });
      if (failed) toast.error(`${failed} of ${list.length} couldn't be deleted`);
      else toast.success(vault ? `Deleted ${what}` : `Moved ${what} to the Bin`);
      sel.clear();
    } catch (e) {
      toast.error("Delete failed", { description: (e as Error).message });
    } finally {
      setBusy(false);
      await refreshAll();
    }
  }

  async function moveTo(targetId: string | null) {
    if (!moving) return;
    for (const e of moving) {
      if (e.kind === "file") await api.updateFile(e.item.id, { folderId: targetId });
      else await api.updateFolder(e.item.id, { parentId: targetId });
    }
    toast.success(`Moved ${moving.length === 1 ? `“${moving[0].item.name}”` : plural(moving.length, "item")}`);
    sel.clear();
    await refreshAll();
  }

  function startUpload(items: Parameters<typeof addUploads>[0]) {
    if (!items.length) return;
    addUploads(items, folderId, space);
  }

  const empty = data && !entries.length;
  const menuFor = (entry: Entry) => (
    <ItemMenu
      entry={entry}
      onDownload={() => entry.kind === "file" && void download(entry.item)}
      onStar={() => entry.kind === "file" && void toggleStar(entry.item)}
      onRename={() => void rename(entry)}
      onMove={() => setMoving([entry])}
      onDelete={() => void remove([entry])}
    />
  );
  const openFile = (f: FileDTO) => {
    const i = previewable.findIndex((p) => p.id === f.id);
    if (i >= 0) setPreviewIndex(i);
    else void download(f);
  };

  return (
    <div
      className="relative min-h-screen"
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => e.currentTarget === e.target && setDragging(false)}
      onDrop={async (e) => {
        e.preventDefault();
        setDragging(false);
        startUpload(await fromDataTransfer(e.dataTransfer));
      }}
    >
      <PageHeader
        title={title}
        above={
          folderId ? (
            <nav aria-label="Breadcrumb" className="-ml-1 flex min-w-0 items-center text-sm text-muted-foreground">
              <Link href={base} className="shrink-0 rounded-full px-1 py-0.5 hover:text-foreground">
                {rootLabel}
              </Link>
              {data?.breadcrumbs.slice(0, -1).map((b) => (
                <span key={b.id} className="flex min-w-0 items-center">
                  <ChevronRight className="size-3.5 shrink-0" />
                  <Link href={`${base}?f=${b.id}`} className="truncate rounded-full px-1 py-0.5 hover:text-foreground">
                    {b.name}
                  </Link>
                </span>
              ))}
            </nav>
          ) : null
        }
        actions={
          <>
            {extraActions}
            <Button
              size="icon"
              variant="ghost"
              onClick={() => setView(view === "list" ? "grid" : "list")}
              aria-label={view === "list" ? "Show as grid" : "Show as list"}
              title={view === "list" ? "Show as grid" : "Show as list"}
            >
              {view === "list" ? <LayoutGrid /> : <List />}
            </Button>
            <Button variant="outline" onClick={newFolder} aria-label="New folder">
              <FolderPlus /> <span className="hidden sm:inline">New folder</span>
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger render={<Button aria-label="Upload" />}>
                <Upload /> <span className="hidden sm:inline">Upload</span>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={() => fileInput.current?.click()}>
                  <FileUp /> Upload files
                </DropdownMenuItem>
                {canPickFolders && (
                  <DropdownMenuItem onClick={() => folderInput.current?.click()}>
                    <FolderUp /> Upload a folder
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        }
        selection={{
          count: sel.count,
          onClear: sel.clear,
          actions: (
            <>
              <BarAction
                icon={<Download />}
                label="Download"
                onClick={() => void downloadMany(selectedFiles)}
                disabled={!selectedFiles.length}
              />
              <BarAction icon={<FolderInput />} label="Move" onClick={() => setMoving(selectedEntries)} />
              <BarAction
                icon={busy ? <Loader2 className="animate-spin" /> : <Trash2 />}
                label={vault ? "Delete" : "Move to Bin"}
                onClick={() => void remove(selectedEntries)}
                disabled={busy}
              />
            </>
          ),
        }}
      />
      <input
        ref={fileInput}
        type="file"
        multiple
        hidden
        onChange={(e) => {
          if (e.target.files?.length) startUpload(Array.from(e.target.files).map((file) => ({ file })));
          e.target.value = "";
        }}
      />
      <input
        ref={folderInput}
        type="file"
        hidden
        {...{ webkitdirectory: "", directory: "" }}
        onChange={(e) => {
          if (e.target.files?.length) startUpload(fromDirectoryInput(e.target.files));
          e.target.value = "";
        }}
      />

      <div className="px-2 pb-10 md:px-8">
        {isLoading && (
          <p className="flex items-center gap-2 px-2 py-6 text-sm text-muted-foreground" role="status">
            <Loader2 className="size-4 animate-spin" /> Loading…
          </p>
        )}
        {error && <p className="px-2 text-sm text-destructive">{(error as Error).message}</p>}

        {empty && (
          <div className="mx-2 mt-4 flex flex-col items-center gap-4 rounded-2xl border border-dashed px-6 py-16 text-center">
            <Upload className="size-8 text-muted-foreground" />
            <div className="space-y-1">
              <p className="text-lg font-semibold">{folderId ? "This folder is empty" : vault ? "Your Locked Folder is empty" : "No files yet"}</p>
              <p className="max-w-sm text-sm text-muted-foreground">
                {vault
                  ? "Drop documents here, or upload them. They're encrypted on this device before they leave it."
                  : "Drop files or folders here, or upload them. They're stored in your own Telegram."}
              </p>
            </div>
            <div className="flex flex-wrap justify-center gap-2">
              <Button onClick={() => fileInput.current?.click()}>
                <FileUp /> Upload files
              </Button>
              {canPickFolders && (
                <Button variant="outline" onClick={() => folderInput.current?.click()}>
                  <FolderUp /> Upload a folder
                </Button>
              )}
            </div>
          </div>
        )}

        {data && !empty && view === "list" && (
          <ul className="overflow-hidden rounded-2xl border bg-card" aria-label="Folder contents">
            {entries.map((entry) => (
              <ListRow
                key={entry.item.id}
                entry={entry}
                href={entry.kind === "folder" ? `${base}?f=${entry.item.id}` : undefined}
                selected={sel.selected.has(entry.item.id)}
                selecting={sel.selecting}
                onToggle={(range) => sel.toggle(entry.item.id, { range })}
                onOpen={() => entry.kind === "file" && openFile(entry.item)}
                progress={progress[entry.item.id]}
                menu={menuFor(entry)}
              />
            ))}
          </ul>
        )}

        {data && !empty && view === "grid" && (
          <div className="space-y-6 pt-2">
            {data.folders.length > 0 && (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                {entries
                  .filter((e) => e.kind === "folder")
                  .map((entry) => (
                    <FolderCard
                      key={entry.item.id}
                      entry={entry}
                      href={`${base}?f=${entry.item.id}`}
                      selected={sel.selected.has(entry.item.id)}
                      selecting={sel.selecting}
                      onToggle={(range) => sel.toggle(entry.item.id, { range })}
                      menu={menuFor(entry)}
                    />
                  ))}
              </div>
            )}
            {data.files.length > 0 && (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
                {entries
                  .filter((e): e is Extract<Entry, { kind: "file" }> => e.kind === "file")
                  .map((entry) => (
                    <FileCard
                      key={entry.item.id}
                      file={entry.item}
                      selected={sel.selected.has(entry.item.id)}
                      selecting={sel.selecting}
                      onToggle={(range) => sel.toggle(entry.item.id, { range })}
                      onOpen={() => openFile(entry.item)}
                      progress={progress[entry.item.id]}
                      menu={menuFor(entry)}
                    />
                  ))}
              </div>
            )}
          </div>
        )}
      </div>

      {dragging && (
        <div className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center bg-primary/10 p-6 md:left-64">
          <div className="flex flex-col items-center gap-3 rounded-3xl border-2 border-dashed border-primary bg-background/95 px-12 py-10 text-center shadow-xl">
            <Upload className="size-8 text-primary" />
            <p className="text-lg font-semibold">Drop to upload to {title}</p>
            {vault && <p className="text-sm text-muted-foreground">Files are encrypted before upload.</p>}
          </div>
        </div>
      )}

      {previewIndex !== null && previewable[previewIndex] && (
        <PreviewDialog
          files={previewable}
          index={previewIndex}
          onIndexChange={setPreviewIndex}
          onClose={() => setPreviewIndex(null)}
          onDownload={download}
        />
      )}

      {moving && (
        <MoveDialog
          title={moving.length === 1 ? `Move “${moving[0].item.name}”` : `Move ${plural(moving.length, "item")}`}
          space={space}
          currentFolderId={folderId}
          excludeFolderIds={moving.filter((e) => e.kind === "folder").map((e) => e.item.id)}
          onMove={moveTo}
          onClose={() => setMoving(null)}
        />
      )}
    </div>
  );
}

// ── pieces ──────────────────────────────────────────────────────────────────

type ItemProps = {
  selected: boolean;
  selecting: boolean;
  onToggle: (range: boolean) => void;
  menu: React.ReactNode;
};

function SelectBox({ label, selected, selecting, onToggle, className }: Omit<ItemProps, "menu"> & { label: string; className?: string }) {
  return (
    <span
      className={cn(
        "flex size-10 shrink-0 items-center justify-center transition-opacity",
        selecting || selected ? "opacity-100" : "opacity-0 group-hover:opacity-100 focus-within:opacity-100 pointer-coarse:hidden",
        className,
      )}
      onClick={(e) => e.stopPropagation()}
    >
      <Checkbox
        checked={selected}
        onCheckedChange={() => onToggle(false)}
        onClick={(e) => {
          if (e.shiftKey) {
            e.preventDefault();
            onToggle(true);
          }
        }}
        aria-label={`Select ${label}`}
        className="bg-card"
      />
    </span>
  );
}

function ListRow({
  entry,
  href,
  selected,
  selecting,
  onToggle,
  onOpen,
  progress,
  menu,
}: ItemProps & { entry: Entry; href?: string; onOpen: () => void; progress?: number }) {
  const press = useLongPress(() => onToggle(false));
  const { item } = entry;
  const file = entry.kind === "file" ? entry.item : null;

  const body = (
    <>
      {file ? (
        <Thumb file={file} className="size-10 shrink-0 rounded-lg" />
      ) : (
        <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-lg", folderColor(item.id).tile)}>
          <Folder className={cn("size-5", folderColor(item.id).icon)} />
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          <span className="truncate text-[0.95rem]">{item.name}</span>
          {file?.starred && <Star className="size-3.5 shrink-0 fill-amber-400 text-amber-400" aria-label="Starred" />}
        </span>
        <span className="block text-xs text-muted-foreground sm:hidden">
          {file ? `${formatBytes(file.size)} · ${formatDate(file.createdAt)}` : "Folder"}
        </span>
      </span>
      <span className="hidden w-24 shrink-0 text-right text-sm text-muted-foreground tabular-nums sm:block">
        {file ? formatBytes(file.size) : ""}
      </span>
      <span className="hidden w-28 shrink-0 text-right text-sm text-muted-foreground md:block">
        {formatDate(item.createdAt)}
      </span>
    </>
  );

  const rowClass = "flex min-w-0 flex-1 items-center gap-3 py-2.5 pr-1 text-left";
  return (
    <li
      className={cn(
        "group flex items-center border-b pl-1 transition-colors last:border-b-0",
        selected ? "bg-accent/70" : "hover:bg-muted/60",
      )}
    >
      <SelectBox label={item.name} selected={selected} selecting={selecting} onToggle={onToggle} />
      {href && !selecting ? (
        <Link href={href} className={rowClass} {...press.handlers} onClick={(e) => press.consumeClick() && e.preventDefault()}>
          {body}
        </Link>
      ) : (
        <button
          type="button"
          className={rowClass}
          {...press.handlers}
          onClick={(e) => {
            if (press.consumeClick()) return;
            if (selecting || e.shiftKey) onToggle(e.shiftKey);
            else onOpen();
          }}
        >
          {body}
        </button>
      )}
      <span className="flex w-12 shrink-0 justify-center">
        {progress !== undefined ? <ProgressBadge value={progress} /> : menu}
      </span>
    </li>
  );
}

function FolderCard({ entry, href, selected, selecting, onToggle, menu }: ItemProps & { entry: Entry; href: string }) {
  const press = useLongPress(() => onToggle(false));
  return (
    <div
      className={cn(
        "group relative flex items-center rounded-2xl border bg-card transition-colors",
        selected ? "border-primary bg-accent/70" : "hover:bg-muted/60",
      )}
    >
      {/* The checkbox appears over the folder icon on hover, so the card has no empty gap. */}
      <SelectBox
        label={entry.item.name}
        selected={selected}
        selecting={selecting}
        onToggle={onToggle}
        className="absolute top-1/2 left-1.5 z-10 -translate-y-1/2"
      />
      <Link
        href={href}
        className="flex min-w-0 flex-1 items-center gap-3 py-3 pl-4"
        {...press.handlers}
        onClick={(e) => {
          if (press.consumeClick() || selecting) {
            e.preventDefault();
            if (selecting) onToggle(e.shiftKey);
          }
        }}
      >
        <Folder
          className={cn(
            "size-5 shrink-0 transition-opacity",
            folderColor(entry.item.id).icon,
            selecting || selected ? "opacity-0" : "pointer-fine:group-hover:opacity-0",
          )}
        />
        <span className="truncate text-sm font-semibold">{entry.item.name}</span>
      </Link>
      <span className="pr-1">{menu}</span>
    </div>
  );
}

function FileCard({
  file,
  selected,
  selecting,
  onToggle,
  onOpen,
  progress,
  menu,
}: ItemProps & { file: FileDTO; onOpen: () => void; progress?: number }) {
  const press = useLongPress(() => onToggle(false));
  return (
    <div
      className={cn(
        "group relative rounded-2xl border bg-card p-2 transition-colors",
        selected ? "border-primary bg-accent/70" : "hover:bg-muted/60",
      )}
    >
      <button
        type="button"
        className="block w-full overflow-hidden rounded-xl bg-muted"
        {...press.handlers}
        onClick={(e) => {
          if (press.consumeClick()) return;
          if (selecting || e.shiftKey) onToggle(e.shiftKey);
          else onOpen();
        }}
        aria-label={file.name}
      >
        <Thumb file={file} className="aspect-square w-full" iconClassName="size-8" />
      </button>
      <SelectBox
        label={file.name}
        selected={selected}
        selecting={selecting}
        onToggle={onToggle}
        className="absolute top-2 left-2"
      />
      <div className="flex items-center gap-1 pt-2 pl-1.5">
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1">
            <span className="truncate text-sm font-semibold" title={file.name}>
              {file.name}
            </span>
            {file.starred && <Star className="size-3 shrink-0 fill-amber-400 text-amber-400" aria-label="Starred" />}
          </span>
          <span className="block text-xs text-muted-foreground">{formatBytes(file.size)}</span>
        </span>
        {progress !== undefined ? <ProgressBadge value={progress} /> : menu}
      </div>
    </div>
  );
}

function ProgressBadge({ value }: { value: number }) {
  return (
    <span className="text-xs font-semibold text-primary tabular-nums" role="status" aria-label="Downloading">
      {Math.round(value * 100)}%
    </span>
  );
}

function ItemMenu({
  entry,
  onDownload,
  onStar,
  onRename,
  onMove,
  onDelete,
}: {
  entry: Entry;
  onDownload: () => void;
  onStar: () => void;
  onRename: () => void;
  onMove: () => void;
  onDelete: () => void;
}) {
  const file = entry.kind === "file" ? entry.item : null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button size="icon-sm" variant="ghost" aria-label={`Actions for ${entry.item.name}`} />}
      >
        <MoreVertical />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {file && (
          <>
            <DropdownMenuItem onClick={onDownload}>
              <Download /> Download
            </DropdownMenuItem>
            <DropdownMenuItem onClick={onStar}>
              <Star /> {file.starred ? "Remove star" : "Add star"}
            </DropdownMenuItem>
          </>
        )}
        <DropdownMenuItem onClick={onRename}>
          <Pencil /> Rename
        </DropdownMenuItem>
        <DropdownMenuItem onClick={onMove}>
          <FolderInput /> Move
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onClick={onDelete}>
          <Trash2 /> Delete
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
