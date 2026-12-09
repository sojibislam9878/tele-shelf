"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, Images, ImageUp, Loader2, MoreVertical, Pencil, Plus, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { api } from "@/lib/api/client";
import { PageHeader, BarAction } from "@/components/common/page-header";
import { confirmDialog, nameDialog } from "@/components/common/dialogs";
import { MediaTimeline } from "@/components/media/media-timeline";
import { CARD_GRID, CoverCard } from "@/components/media/cover-card";
import { plural } from "@/components/files/bulk-actions";
import { useMemo } from "react";

export function AlbumsView() {
  const id = useSearchParams().get("id");
  return id ? <AlbumDetail key={id} id={id} /> : <AlbumList />;
}

function AlbumList() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { data, isLoading, error } = useQuery({ queryKey: ["albums"], queryFn: api.albums });

  async function create() {
    const name = await nameDialog({ title: "New album", label: "Album name", action: "Create" });
    if (!name) return;
    try {
      const { album } = await api.createAlbum(name);
      await queryClient.invalidateQueries({ queryKey: ["albums"] });
      router.push(`/albums?id=${album.id}`);
    } catch (e) {
      toast.error("Couldn't create the album", { description: (e as Error).message });
    }
  }

  return (
    <div>
      <PageHeader
        title="Albums"
        actions={
          <Button onClick={create}>
            <Plus /> <span className="hidden sm:inline">New album</span>
          </Button>
        }
      />
      <div className="px-4 pb-10 md:px-8">
        {isLoading && (
          <p className="flex items-center gap-2 py-6 text-sm text-muted-foreground" role="status">
            <Loader2 className="size-4 animate-spin" /> Loading albums…
          </p>
        )}
        {error && <p className="text-sm text-destructive">{(error as Error).message}</p>}
        {data && data.albums.length === 0 && (
          <div className="mt-6 flex flex-col items-center gap-4 rounded-2xl border border-dashed px-6 py-16 text-center">
            <Images className="size-8 text-muted-foreground" />
            <div className="space-y-1">
              <p className="text-lg font-semibold">No albums yet</p>
              <p className="max-w-sm text-sm text-muted-foreground">
                Create one here, or select photos anywhere and choose Add to album. Photos stay where they are; an album just
                collects them.
              </p>
            </div>
            <Button onClick={create}>
              <Plus /> New album
            </Button>
          </div>
        )}
        {data && data.albums.length > 0 && (
          <div className={CARD_GRID}>
            {data.albums.map((a) => (
              <CoverCard
                key={a.id}
                href={`/albums?id=${a.id}`}
                cover={a.cover}
                fallback={<Images />}
                title={a.name}
                subtitle={plural(a.count, "item")}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function AlbumDetail({ id }: { id: string }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { data, error } = useQuery({ queryKey: ["albums", id], queryFn: () => api.album(id) });
  const filter = useMemo(() => ({ album: id }), [id]);
  const album = data?.album;

  async function rename() {
    if (!album) return;
    const name = await nameDialog({ title: "Rename album", label: "Album name", initial: album.name, action: "Rename" });
    if (!name) return;
    await api.updateAlbum(id, { name });
    await queryClient.invalidateQueries({ queryKey: ["albums"] });
    toast.success(`Renamed to ${name}`);
  }

  async function remove() {
    if (!album) return;
    const ok = await confirmDialog({
      title: `Delete the album “${album.name}”?`,
      description: "Only the album is deleted. The photos and videos in it stay in your library.",
      action: "Delete album",
      destructive: true,
    });
    if (!ok) return;
    await api.deleteAlbum(id);
    await queryClient.invalidateQueries({ queryKey: ["albums"] });
    toast.success("Album deleted");
    router.push("/albums");
  }

  if (error) return <p className="p-8 text-sm text-destructive">{(error as Error).message}</p>;

  return (
    <MediaTimeline
      title={album?.name ?? "…"}
      above={
        <Link href="/albums" className="-ml-1 inline-flex items-center gap-0.5 rounded-full px-1 py-0.5 text-sm text-muted-foreground hover:text-foreground">
          <ChevronLeft className="size-3.5" /> Albums
        </Link>
      }
      filter={filter}
      headerActions={
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button size="icon" variant="ghost" aria-label="Album actions" />}>
            <MoreVertical />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onClick={rename}>
              <Pencil /> Rename album
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onClick={remove}>
              <Trash2 /> Delete album
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      }
      empty={{
        icon: <Images />,
        title: "This album is empty",
        body: "Go to Photos, select some, and choose Add to album.",
        action: (
          <Button nativeButton={false} render={<Link href="/photos" />}>
            Go to Photos
          </Button>
        ),
      }}
      selectionActions={({ files, clear, refresh }) => (
        <>
          {files.length === 1 && (
            <BarAction
              icon={<ImageUp />}
              label="Set as cover"
              onClick={async () => {
                await api.updateAlbum(id, { coverFileId: files[0].id });
                toast.success("Album cover updated");
                clear();
                await refresh();
              }}
            />
          )}
          <BarAction
            icon={<X />}
            label="Remove from album"
            onClick={async () => {
              await api.removeFromAlbum(id, files.map((f) => f.id));
              toast.success(`Removed ${plural(files.length, "item")} from the album`);
              clear();
              await refresh();
            }}
          />
        </>
      )}
    />
  );
}
