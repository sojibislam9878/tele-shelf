"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ChevronRight,
  Download,
  Folder,
  FolderInput,
  FolderPlus,
  FolderUp,
  Loader2,
  Pencil,
  Star,
  Trash2,
  Upload,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { api } from "@/lib/api/client";
import { useAppSession } from "@/components/layout/app-session";
import { getAuthorizedClient } from "@/lib/telegram/client";
import { deleteChannelMessages } from "@/lib/telegram/upload";
import { fileKind, formatBytes, formatDate } from "@/lib/format";
import { fromDataTransfer, fromDirectoryInput } from "@/lib/files/collect";
import { useUploads } from "@/stores/uploads";
import type { FileDTO, FolderDTO } from "@/types";
import { PreviewDialog } from "./preview-dialog";
import { MoveDialog } from "./move-dialog";
import { Thumb } from "./thumb";
import { useDownload } from "./use-download";

type MoveTarget = { kind: "file"; item: FileDTO } | { kind: "folder"; item: FolderDTO };

export function FileBrowser() {
  const folderId = useSearchParams().get("f");
  const { peer } = useAppSession();
  const queryClient = useQueryClient();
  const addUploads = useUploads((s) => s.add);
  const fileInput = useRef<HTMLInputElement>(null);
  const folderInput = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [previewIndex, setPreviewIndex] = useState<number | null>(null);
  const [moving, setMoving] = useState<MoveTarget | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const { download, progress } = useDownload();

  const key = ["folder", folderId];
  const { data, isLoading, error } = useQuery({ queryKey: key, queryFn: () => api.folder(folderId) });
  const refresh = () => queryClient.invalidateQueries({ queryKey: key });
  const refreshAll = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ["folder"] }),
      queryClient.invalidateQueries({ queryKey: ["folders-all"] }),
      queryClient.invalidateQueries({ queryKey: ["gallery"] }),
    ]);

  const previewable = useMemo(() => (data?.files ?? []).filter((f) => fileKind(f.mimeType) !== "other"), [data]);

  async function newFolder() {
    const name = window.prompt("Folder name")?.trim();
    if (!name) return;
    await api.createFolder(name, folderId);
    await refreshAll();
  }

  async function renameFolder(f: FolderDTO) {
    const name = window.prompt("Rename folder", f.name)?.trim();
    if (!name || name === f.name) return;
    await api.updateFolder(f.id, { name });
    await refreshAll();
  }

  async function removeFolder(f: FolderDTO) {
    if (!window.confirm(`Delete folder "${f.name}" and everything inside it? This also deletes the files from Telegram.`)) return;
    setBusy(f.id);
    try {
      const { messageIds } = await api.deleteFolder(f.id);
      await deleteChannelMessages(await getAuthorizedClient(), peer, messageIds);
    } catch (e) {
      window.alert(`Delete failed: ${(e as Error).message}`);
    } finally {
      setBusy(null);
      await refreshAll();
    }
  }

  async function renameFile(f: FileDTO) {
    const name = window.prompt("Rename file", f.name)?.trim();
    if (!name || name === f.name) return;
    await api.updateFile(f.id, { name });
    await refresh();
  }

  async function toggleStar(f: FileDTO) {
    await api.updateFile(f.id, { starred: !f.starred });
    await refresh();
  }

  async function removeFile(f: FileDTO) {
    if (!window.confirm(`Delete "${f.name}"? It will also be deleted from Telegram.`)) return;
    setBusy(f.id);
    try {
      const { messageIds } = await api.deleteFile(f.id);
      await deleteChannelMessages(await getAuthorizedClient(), peer, messageIds);
    } catch (e) {
      window.alert(`Delete failed: ${(e as Error).message}`);
    } finally {
      setBusy(null);
      await refreshAll();
    }
  }

  async function moveTo(targetId: string | null) {
    if (!moving) return;
    if (moving.kind === "file") await api.updateFile(moving.item.id, { folderId: targetId });
    else await api.updateFolder(moving.item.id, { parentId: targetId });
    await refreshAll();
  }

  const empty = data && !data.folders.length && !data.files.length;

  return (
    <div
      className="relative min-h-screen p-4 md:p-6"
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => e.currentTarget === e.target && setDragging(false)}
      onDrop={async (e) => {
        e.preventDefault();
        setDragging(false);
        const items = await fromDataTransfer(e.dataTransfer);
        if (items.length) addUploads(items, folderId);
      }}
    >
      {/* Toolbar */}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <nav className="flex min-w-0 flex-1 items-center gap-1 text-sm" aria-label="Breadcrumb">
          <Link href="/files" className={cn("rounded px-1.5 py-1 hover:bg-muted", !folderId && "font-semibold")}>
            My files
          </Link>
          {data?.breadcrumbs.map((b, i) => (
            <span key={b.id} className="flex min-w-0 items-center gap-1">
              <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
              <Link
                href={`/files?f=${b.id}`}
                className={cn("truncate rounded px-1.5 py-1 hover:bg-muted", i === data.breadcrumbs.length - 1 && "font-semibold")}
              >
                {b.name}
              </Link>
            </span>
          ))}
        </nav>
        <Button variant="outline" onClick={newFolder}>
          <FolderPlus /> <span className="hidden sm:inline">New folder</span>
        </Button>
        <Button variant="outline" onClick={() => folderInput.current?.click()}>
          <FolderUp /> <span className="hidden sm:inline">Upload folder</span>
        </Button>
        <Button onClick={() => fileInput.current?.click()}>
          <Upload /> Upload
        </Button>
        <input
          ref={fileInput}
          type="file"
          multiple
          hidden
          onChange={(e) => {
            if (e.target.files?.length) addUploads(Array.from(e.target.files).map((file) => ({ file })), folderId);
            e.target.value = "";
          }}
        />
        <input
          ref={folderInput}
          type="file"
          hidden
          {...{ webkitdirectory: "", directory: "" }}
          onChange={(e) => {
            if (e.target.files?.length) addUploads(fromDirectoryInput(e.target.files), folderId);
            e.target.value = "";
          }}
        />
      </div>

      {isLoading && (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> Loading…
        </div>
      )}
      {error && <p className="text-sm text-destructive">{(error as Error).message}</p>}

      {empty && (
        <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed p-10 text-center text-sm text-muted-foreground">
          <Upload className="size-6" />
          This folder is empty. Drop files or folders here, or use Upload.
        </div>
      )}

      {data && !empty && (
        <ul className="divide-y rounded-xl border">
          {data.folders.map((f) => (
            <li key={f.id} className="flex items-center gap-3 px-3 py-2 hover:bg-muted/50">
              <div className="flex size-10 shrink-0 items-center justify-center">
                <Folder className="size-6 text-amber-500" />
              </div>
              <Link href={`/files?f=${f.id}`} className="min-w-0 flex-1 truncate text-sm font-medium">
                {f.name}
              </Link>
              {busy === f.id ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <RowActions>
                  <IconBtn label="Move" onClick={() => setMoving({ kind: "folder", item: f })} icon={<FolderInput />} />
                  <IconBtn label="Rename" onClick={() => renameFolder(f)} icon={<Pencil />} />
                  <IconBtn label="Delete" onClick={() => removeFolder(f)} icon={<Trash2 />} />
                </RowActions>
              )}
            </li>
          ))}

          {data.files.map((f) => {
            const pIndex = previewable.findIndex((p) => p.id === f.id);
            const dl = progress[f.id];
            return (
              <li key={f.id} className="flex items-center gap-3 px-3 py-2 hover:bg-muted/50">
                <button
                  className="shrink-0 disabled:cursor-default"
                  disabled={pIndex < 0}
                  onClick={() => setPreviewIndex(pIndex)}
                  aria-label={`Preview ${f.name}`}
                >
                  <Thumb file={f} className="size-10 rounded-md" />
                </button>
                <button
                  className="min-w-0 flex-1 truncate text-left text-sm disabled:cursor-default"
                  disabled={pIndex < 0}
                  onClick={() => setPreviewIndex(pIndex)}
                  title={f.name}
                >
                  {f.name}
                </button>
                <span className="hidden w-20 text-right text-xs text-muted-foreground sm:block">{formatBytes(f.size)}</span>
                <span className="hidden w-24 text-right text-xs text-muted-foreground md:block">{formatDate(f.createdAt)}</span>
                {busy === f.id ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <RowActions>
                    {dl !== undefined ? (
                      <span className="w-8 text-center text-xs tabular-nums">{Math.round(dl * 100)}%</span>
                    ) : (
                      <IconBtn label="Download" onClick={() => download(f)} icon={<Download />} />
                    )}
                    <IconBtn
                      label={f.starred ? "Unstar" : "Star"}
                      onClick={() => toggleStar(f)}
                      icon={<Star className={f.starred ? "fill-amber-400 text-amber-400" : undefined} />}
                    />
                    <IconBtn label="Move" onClick={() => setMoving({ kind: "file", item: f })} icon={<FolderInput />} />
                    <IconBtn label="Rename" onClick={() => renameFile(f)} icon={<Pencil />} />
                    <IconBtn label="Delete" onClick={() => removeFile(f)} icon={<Trash2 />} />
                  </RowActions>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {dragging && (
        <div className="pointer-events-none absolute inset-2 z-20 flex items-center justify-center rounded-xl border-2 border-dashed border-primary bg-primary/5 text-sm font-medium">
          Drop files or folders to upload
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
          title={`Move "${moving.item.name}"`}
          currentFolderId={moving.kind === "file" ? moving.item.folderId : moving.item.parentId}
          excludeFolderId={moving.kind === "folder" ? moving.item.id : undefined}
          onMove={moveTo}
          onClose={() => setMoving(null)}
        />
      )}
    </div>
  );
}

function RowActions({ children }: { children: React.ReactNode }) {
  return <div className="flex shrink-0 items-center">{children}</div>;
}

function IconBtn({ label, onClick, icon }: { label: string; onClick: () => void; icon: React.ReactNode }) {
  return (
    <Button size="icon-sm" variant="ghost" onClick={onClick} aria-label={label} title={label}>
      {icon}
    </Button>
  );
}
