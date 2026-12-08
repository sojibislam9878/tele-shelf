"use client";

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Folder, FolderOpen, Home, Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { api } from "@/lib/api/client";

type FolderNode = { id: string; name: string; parentId: string | null };

type Props = {
  title: string;
  currentFolderId: string | null; // where the item is now
  excludeFolderId?: string; // when moving a folder: it and its subtree are not valid targets
  onMove: (targetId: string | null) => Promise<void>;
  onClose: () => void;
};

export function MoveDialog({ title, currentFolderId, excludeFolderId, onMove, onClose }: Props) {
  const { data, isLoading } = useQuery({ queryKey: ["folders-all"], queryFn: api.allFolders });
  const [target, setTarget] = useState<string | null | undefined>(undefined);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Depth-first ordered tree with depth, minus the excluded subtree.
  const rows = useMemo(() => {
    const folders = data?.folders ?? [];
    const byParent = new Map<string | null, FolderNode[]>();
    for (const f of folders) byParent.set(f.parentId, [...(byParent.get(f.parentId) ?? []), f]);
    const out: { folder: FolderNode; depth: number }[] = [];
    const visit = (parentId: string | null, depth: number) => {
      for (const f of byParent.get(parentId) ?? []) {
        if (f.id === excludeFolderId) continue;
        out.push({ folder: f, depth });
        visit(f.id, depth + 1);
      }
    };
    visit(null, 0);
    return out;
  }, [data, excludeFolderId]);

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
        disabled={isCurrent}
        onClick={() => setTarget(id)}
        className={cn(
          "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted disabled:opacity-50",
          target === id && "bg-primary/10 font-medium",
        )}
        style={{ paddingLeft: 8 + depth * 16 }}
      >
        {label}
        {isCurrent && <span className="ml-auto text-xs text-muted-foreground">current</span>}
      </button>
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="flex max-h-[80vh] w-full max-w-md flex-col rounded-t-xl bg-background shadow-xl sm:rounded-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b px-4 py-3">
          <h2 className="truncate text-sm font-semibold">{title}</h2>
          <Button size="icon-sm" variant="ghost" onClick={onClose} aria-label="Close">
            <X />
          </Button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-2">
          {isLoading ? (
            <div className="flex items-center gap-2 p-3 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" /> Loading folders…
            </div>
          ) : (
            <>
              {option(
                null,
                <>
                  <Home className="size-4" /> My files
                </>,
              )}
              {rows.map(({ folder, depth }) =>
                option(
                  folder.id,
                  <>
                    {target === folder.id ? <FolderOpen className="size-4 text-amber-500" /> : <Folder className="size-4 text-amber-500" />}
                    <span className="truncate">{folder.name}</span>
                  </>,
                  depth + 1,
                ),
              )}
            </>
          )}
        </div>
        {error && <p className="px-4 pb-2 text-sm text-destructive">{error}</p>}
        <div className="flex justify-end gap-2 border-t px-4 py-3">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={confirm} disabled={target === undefined || saving}>
            {saving ? "Moving…" : "Move here"}
          </Button>
        </div>
      </div>
    </div>
  );
}
