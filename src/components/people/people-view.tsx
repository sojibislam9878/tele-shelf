"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, Combine, Eye, EyeOff, Loader2, MoreVertical, Pencil, UsersRound } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { api } from "@/lib/api/client";
import { PageHeader } from "@/components/common/page-header";
import { nameDialog } from "@/components/common/dialogs";
import { MediaTimeline } from "@/components/media/media-timeline";
import { plural } from "@/components/files/bulk-actions";
import { faceScan, resetFaceClusters } from "@/lib/media/face-scan";
import type { PersonDTO } from "@/types";
import { FaceAvatar } from "./face-avatar";

export function PeopleView() {
  const id = useSearchParams().get("id");
  return id ? <PersonDetail key={id} id={id} /> : <PeopleList />;
}

const INITIAL_PEOPLE = 24;
const PEOPLE_GRID = "grid grid-cols-3 gap-x-3 gap-y-5 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-8";

function PersonTile({ p }: { p: PersonDTO }) {
  return (
    <Link href={`/people?id=${p.id}`} className="group flex min-w-0 flex-col items-center gap-2 text-center">
      <FaceAvatar file={p.cover.file} box={p.cover.box} className="w-full transition-opacity group-hover:opacity-90" />
      <span className="w-full truncate text-sm font-semibold">{p.name ?? <span className="font-normal text-muted-foreground">Add a name</span>}</span>
    </Link>
  );
}

function PeopleList() {
  const params = useSearchParams();
  const showHidden = params.get("hidden") === "1";
  const { data, isLoading, error } = useQuery({ queryKey: ["people", showHidden], queryFn: () => api.people(showHidden) });
  const scan = faceScan.useScan();
  const [showAll, setShowAll] = useState(false);

  useEffect(() => {
    void faceScan.start();
  }, []);

  // Named people first, then by how often they appear (the API sorts).
  // The first INITIAL_PEOPLE are shown; the rest wait behind a button.
  const [main, rest] = useMemo(() => {
    const list = data?.people ?? [];
    return [list.slice(0, INITIAL_PEOPLE), list.slice(INITIAL_PEOPLE)];
  }, [data]);

  return (
    <div>
      <PageHeader
        title={showHidden ? "Hidden people" : "People"}
        above={
          showHidden ? (
            <Link href="/people" className="-ml-1 inline-flex items-center gap-0.5 rounded-full px-1 py-0.5 text-sm text-muted-foreground hover:text-foreground">
              <ChevronLeft className="size-3.5" /> People
            </Link>
          ) : null
        }
        actions={
          !showHidden && (
            <Button variant="ghost" nativeButton={false} render={<Link href="/people?hidden=1" />}>
              <EyeOff /> <span className="hidden sm:inline">Hidden</span>
            </Button>
          )
        }
      />
      <div className="space-y-6 px-4 pb-10 md:px-8">
        {!showHidden && scan.running && (
          <p className="flex items-center gap-2 rounded-xl bg-accent px-4 py-3 text-sm text-accent-foreground" role="status">
            <Loader2 className="size-4 shrink-0 animate-spin" />
            {scan.remaining == null
              ? "Loading face recognition (about 12 MB, only the first time)…"
              : `Looking for faces in ${plural(scan.remaining, "photo")}. This runs on your device.`}
          </p>
        )}
        {scan.error && <p className="text-sm text-destructive">Face scan stopped: {scan.error}</p>}
        {isLoading && (
          <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
            <Loader2 className="size-4 animate-spin" /> Loading people…
          </p>
        )}
        {error && <p className="text-sm text-destructive">{(error as Error).message}</p>}
        {data && data.people.length === 0 && !scan.running && (
          <div className="flex flex-col items-center gap-4 rounded-2xl border border-dashed px-6 py-16 text-center">
            <UsersRound className="size-8 text-muted-foreground" />
            <div className="space-y-1">
              <p className="text-lg font-semibold">{showHidden ? "No hidden people" : "No people found yet"}</p>
              <p className="max-w-sm text-sm text-muted-foreground">
                {showHidden
                  ? "People you hide from the People page are listed here."
                  : "Faces are found and grouped on your device, using the photo thumbnails. Nothing is sent to a face service."}
              </p>
            </div>
          </div>
        )}
        {main.length > 0 && (
          <div className={PEOPLE_GRID}>
            {main.map((p) => (
              <PersonTile key={p.id} p={p} />
            ))}
          </div>
        )}
        {rest.length > 0 &&
          (showAll ? (
            <div className={PEOPLE_GRID}>
              {rest.map((p) => (
                <PersonTile key={p.id} p={p} />
              ))}
            </div>
          ) : (
            <Button variant="outline" onClick={() => setShowAll(true)}>
              Show {rest.length} more
            </Button>
          ))}
      </div>
    </div>
  );
}

function PersonDetail({ id }: { id: string }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { data, error } = useQuery({ queryKey: ["people", "one", id], queryFn: () => api.person(id) });
  const filter = useMemo(() => ({ person: id, kind: "all" as const }), [id]);
  const [merging, setMerging] = useState(false);
  const person = data?.person;

  const refresh = () =>
    Promise.all([queryClient.invalidateQueries({ queryKey: ["people"] }), queryClient.invalidateQueries({ queryKey: ["collections"] })]);

  async function rename() {
    const name = await nameDialog({
      title: person?.name ? "Rename" : "Add a name",
      label: "Name",
      initial: person?.name ?? "",
      action: "Save",
    });
    if (!name) return;
    await api.updatePerson(id, { name });
    await refresh();
  }

  async function toggleHidden() {
    if (!person) return;
    await api.updatePerson(id, { hidden: !person.hidden });
    toast.success(person.hidden ? "Shown on People again" : "Hidden from People");
    await refresh();
  }

  if (error) return <p className="p-8 text-sm text-destructive">{(error as Error).message}</p>;

  return (
    <>
      <MediaTimeline
        title={
          person?.name ?? (
            <button type="button" onClick={rename} className="text-muted-foreground hover:text-foreground">
              Add a name
            </button>
          )
        }
        above={
          <Link href="/people" className="-ml-1 inline-flex items-center gap-0.5 rounded-full px-1 py-0.5 text-sm text-muted-foreground hover:text-foreground">
            <ChevronLeft className="size-3.5" /> People
          </Link>
        }
        filter={filter}
        headerActions={
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button size="icon" variant="ghost" aria-label="Person actions" />}>
              <MoreVertical />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={rename}>
                <Pencil /> {person?.name ? "Rename" : "Add a name"}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setMerging(true)}>
                <Combine /> Same person as…
              </DropdownMenuItem>
              <DropdownMenuItem onClick={toggleHidden}>
                {person?.hidden ? <Eye /> : <EyeOff />} {person?.hidden ? "Show on People" : "Hide from People"}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        }
        empty={{ icon: <UsersRound />, title: "No photos", body: "The photos of this person were deleted." }}
      />
      {merging && (
        <MergeDialog
          sourceId={id}
          onClose={() => setMerging(false)}
          onMerged={async (targetId) => {
            resetFaceClusters();
            await refresh();
            router.replace(`/people?id=${targetId}`);
          }}
        />
      )}
    </>
  );
}

/** Fix a split: move this person's faces into another person. */
function MergeDialog({ sourceId, onClose, onMerged }: { sourceId: string; onClose: () => void; onMerged: (targetId: string) => void }) {
  const { data, isLoading } = useQuery({ queryKey: ["people", false], queryFn: () => api.people(false) });
  const [saving, setSaving] = useState<string | null>(null);
  const others = (data?.people ?? []).filter((p) => p.id !== sourceId);

  async function merge(target: PersonDTO) {
    setSaving(target.id);
    try {
      await api.updatePerson(sourceId, { mergeInto: target.id });
      toast.success(target.name ? `Merged into ${target.name}` : "Merged");
      onClose();
      onMerged(target.id);
    } catch (e) {
      toast.error("Couldn't merge", { description: (e as Error).message });
      setSaving(null);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="flex max-h-[85vh] flex-col sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Same person as…</DialogTitle>
        </DialogHeader>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {isLoading && <Loader2 className="mx-auto size-5 animate-spin text-muted-foreground" />}
          <div className="grid grid-cols-3 gap-3 sm:grid-cols-4">
            {others.map((p) => (
              <button
                key={p.id}
                type="button"
                disabled={!!saving}
                onClick={() => merge(p)}
                className="flex min-w-0 flex-col items-center gap-1.5 rounded-xl p-2 hover:bg-muted disabled:opacity-60"
              >
                <FaceAvatar file={p.cover.file} box={p.cover.box} className="w-full" />
                <span className="w-full truncate text-xs">{p.name ?? plural(p.count, "photo")}</span>
              </button>
            ))}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
