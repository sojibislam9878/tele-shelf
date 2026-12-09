"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Images, Loader2, Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { api } from "@/lib/api/client";
import { Thumb } from "@/components/files/thumb";
import { plural } from "@/components/files/bulk-actions";
import type { FileDTO } from "@/types";

/** Pick an album for the selected files, or create a new one with them. */
export function AddToAlbumDialog({ files, onDone, onClose }: { files: FileDTO[]; onDone: () => void; onClose: () => void }) {
  const { data, isLoading } = useQuery({ queryKey: ["albums"], queryFn: api.albums });
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [saving, setSaving] = useState<string | null>(null);
  const fileIds = files.map((f) => f.id);
  const what = plural(files.length, "item");

  async function addTo(albumId: string, albumName: string) {
    setSaving(albumId);
    try {
      const { added } = await api.addToAlbum(albumId, fileIds);
      toast.success(added ? `Added ${plural(added, "item")} to ${albumName}` : `Already in ${albumName}`);
      onDone();
      onClose();
    } catch (e) {
      toast.error("Couldn't add to the album", { description: (e as Error).message });
      setSaving(null);
    }
  }

  async function create(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    setSaving("new");
    try {
      await api.createAlbum(trimmed, fileIds);
      toast.success(`Created ${trimmed} with ${what}`);
      onDone();
      onClose();
    } catch (err) {
      toast.error("Couldn't create the album", { description: (err as Error).message });
      setSaving(null);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="flex max-h-[85vh] flex-col sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Add {what} to an album</DialogTitle>
        </DialogHeader>

        {creating ? (
          <form onSubmit={create} className="grid gap-4">
            <Input placeholder="Album name" aria-label="Album name" value={name} onChange={(e) => setName(e.target.value)} autoFocus maxLength={200} />
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => setCreating(false)}>
                Back
              </Button>
              <Button type="submit" disabled={!name.trim() || saving === "new"}>
                {saving === "new" ? <Loader2 className="animate-spin" /> : null} Create album
              </Button>
            </DialogFooter>
          </form>
        ) : (
          <div className="-mx-2 min-h-0 flex-1 overflow-y-auto">
            <button
              type="button"
              onClick={() => setCreating(true)}
              className="flex min-h-14 w-full items-center gap-3 rounded-xl px-2 text-left text-sm font-semibold hover:bg-muted"
            >
              <span className="flex size-11 items-center justify-center rounded-lg bg-accent text-accent-foreground">
                <Plus className="size-5" />
              </span>
              New album
            </button>
            {isLoading && (
              <p className="flex items-center gap-2 p-3 text-sm text-muted-foreground">
                <Loader2 className="size-4 animate-spin" /> Loading albums…
              </p>
            )}
            {data?.albums.map((a) => (
              <button
                key={a.id}
                type="button"
                disabled={!!saving}
                onClick={() => addTo(a.id, a.name)}
                className="flex min-h-14 w-full items-center gap-3 rounded-xl px-2 text-left hover:bg-muted disabled:opacity-60"
              >
                {a.cover ? (
                  <Thumb file={a.cover} className="size-11 rounded-lg" />
                ) : (
                  <span className="flex size-11 items-center justify-center rounded-lg bg-muted">
                    <Images className="size-5 text-muted-foreground" />
                  </span>
                )}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">{a.name}</span>
                  <span className="block text-xs text-muted-foreground">{plural(a.count, "item")}</span>
                </span>
                {saving === a.id && <Loader2 className="size-4 animate-spin" />}
              </button>
            ))}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
