"use client";

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Folder, FolderOpen, Home, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { folderColor } from "@/lib/colors";
import { api, type Space } from "@/lib/api/client";
import { decryptName } from "@/lib/crypto/file-crypto";
import { vaultKeys } from "@/stores/vault";

type FolderNode = { id: string; name: string; parentId: string | null };

type Props = {
  title: string;
  space?: Space;
  currentFolderId: string | null; // where the items are now
  excludeFolderIds?: string[]; // folders being moved: they and their subtrees are not valid targets
  onMove: (targetId: string | null) => Promise<void>;
  onClose: () => void;
};

export function MoveDialog({ title, space = "files", currentFolderId, excludeFolderIds = [], onMove, onClose }: Props) {
  const { data, isLoading } = useQuery({
    queryKey: ["folders-all", space],
    queryFn: async () => {
      const res = await api.allFolders(space);
      if (space !== "vault") return res;
      const keys = vaultKeys();
      const folders = await Promise.all(
        res.folders.map(async (f) => ({ ...f, name: await decryptName(keys, f.name).catch(() => "(unreadable name)") })),
      );
      return { folders: folders.sort((a, b) => a.name.localeCompare(b.name)) };
    },
  });
  const [target, setTarget] = useState<string | null | undefined>(undefined);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const excluded = excludeFolderIds.join(",");

  // Depth-first ordered tree with depth, minus the excluded subtrees.
  const rows = useMemo(() => {
    const skip = new Set(excluded ? excluded.split(",") : []);
    const folders = data?.folders ?? [];
    const byParent = new Map<string | null, FolderNode[]>();
    for (const f of folders) byParent.set(f.parentId, [...(byParent.get(f.parentId) ?? []), f]);
    const out: { folder: FolderNode; depth: number }[] = [];
    const visit = (parentId: string | null, depth: number) => {
      for (const f of byParent.get(parentId) ?? []) {
        if (skip.has(f.id)) continue;
        out.push({ folder: f, depth });
        visit(f.id, depth + 1);
      }
    };
    visit(null, 0);
    return out;
  }, [data, excluded]);

  async function confirm() {
    if (target === undefined) return;
    setSaving(true);
    setError(null);
    try {
      await onMove(target);
      onClose();
    } catch (e) {
      setError((e as Error).message);
      setSaving(false);
    }
  }

  const option = (id: string | null, label: React.ReactNode, depth = 0) => {
    const isCurrent = id === currentFolderId;
    return (
      <button
        key={id ?? "root"}
        type="button"
        disabled={isCurrent}
        onClick={() => setTarget(id)}
        aria-pressed={target === id}
        className={cn(
          "flex min-h-11 w-full items-center gap-2.5 rounded-xl px-3 text-left text-sm transition-colors hover:bg-muted disabled:cursor-default disabled:opacity-50",
          target === id && "bg-accent font-semibold text-accent-foreground hover:bg-accent",
        )}
        style={{ paddingLeft: 12 + depth * 20 }}
      >
        {label}
        {isCurrent && <span className="ml-auto text-xs text-muted-foreground">Current</span>}
      </button>
    );
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="flex max-h-[85vh] flex-col sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="truncate pr-8">{title}</DialogTitle>
        </DialogHeader>
        <div className="-mx-2 min-h-0 flex-1 overflow-y-auto">
          {isLoading ? (
            <p className="flex items-center gap-2 p-3 text-sm text-muted-foreground" role="status">
              <Loader2 className="size-4 animate-spin" /> Loading folders…
            </p>
          ) : (
            <>
              {option(
                null,
                <>
                  <Home className="size-4 shrink-0" /> {space === "vault" ? "Locked Folder" : "Files"}
                </>,
              )}
              {rows.map(({ folder, depth }) =>
                option(
                  folder.id,
                  <>
                    {target === folder.id ? (
                      <FolderOpen className={cn("size-4 shrink-0", folderColor(folder.id).icon)} />
                    ) : (
                      <Folder className={cn("size-4 shrink-0", folderColor(folder.id).icon)} />
                    )}
                    <span className="truncate">{folder.name}</span>
                  </>,
                  depth + 1,
                ),
              )}
            </>
          )}
        </div>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={confirm} disabled={target === undefined || saving}>
            {saving ? "Moving…" : "Move here"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
