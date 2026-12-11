"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api/client";
import { FolderSync, Loader2, MoreVertical, Plus, RefreshCw, ShieldAlert, Smartphone, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { PageHeader } from "@/components/common/page-header";
import { confirmDialog } from "@/components/common/dialogs";
import { plural } from "@/components/files/bulk-actions";
import {
  addSource,
  BACKUP_ROOT,
  backupSupported,
  removeSource,
  resumeSource,
  scanAll,
  scanSource,
  setMediaOnly,
  useBackup,
  type BackupSource,
} from "@/lib/backup/backup";
import { phonePlatform } from "@/lib/backup/phone-backup";
import { PhoneBackupSection } from "./phone-backup-section";

const APK_URL = "https://github.com/sojibislam9878/tele-shelf/releases/download/android-latest/Tele-Shelf.apk";

function ago(ts: number | null) {
  if (!ts) return "not yet";
  const min = Math.round((Date.now() - ts) / 60000);
  if (min < 1) return "just now";
  if (min < 60) return `${min} min ago`;
  return new Date(ts).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

export function BackupView() {
  const { sources, status, loaded } = useBackup();
  const [supported, setSupported] = useState<boolean | null>(null);
  const [platform, setPlatform] = useState<ReturnType<typeof phonePlatform>>("web");

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- feature detection needs the browser
    setSupported(backupSupported());
    setPlatform(phonePlatform());
  }, []);

  async function add() {
    try {
      const src = await addSource();
      if (src) toast.success(`Backing up ${src.name}`, { description: `New files go to Files › ${BACKUP_ROOT} › ${src.name}.` });
    } catch (e) {
      toast.error("Couldn't add the folder", { description: (e as Error).message });
    }
  }

  if (platform === "app") {
    return (
      <div>
        <PageHeader title="Backup" />
        <div className="max-w-3xl px-4 pb-10 md:px-8">
          <PhoneBackupSection />
        </div>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title="Backup"
        actions={
          supported && sources.length > 0 ? (
            <>
              <Button variant="ghost" onClick={() => void scanAll()} aria-label="Check all folders now">
                <RefreshCw /> <span className="hidden sm:inline">Check now</span>
              </Button>
              <Button onClick={add}>
                <Plus /> <span className="hidden sm:inline">Add folder</span>
              </Button>
            </>
          ) : null
        }
      />
      <div className="max-w-3xl space-y-6 px-4 pb-10 md:px-8">
        <p className="text-[0.95rem] text-muted-foreground">
          Pick folders on this computer. While Tele-Shelf is open in this browser, it checks them when you open the app and
          every 10 minutes, and uploads anything new to <span className="font-semibold text-foreground">Files › {BACKUP_ROOT}</span>.
          Files you delete or move on your computer stay in Tele-Shelf.
        </p>

        {supported === false && (
          <div className="flex gap-3 rounded-2xl border bg-card p-5">
            <ShieldAlert className="size-5 shrink-0 text-primary" />
            <div className="space-y-1 text-sm">
              <p className="font-semibold">This browser can&apos;t back up folders</p>
              <p className="text-muted-foreground">
                Automatic backup needs Chrome or Edge on a computer. Firefox, Safari and phone browsers don&apos;t let websites
                watch folders. You can still upload folders by hand in Files.
              </p>
            </div>
          </div>
        )}

        {supported && loaded && sources.length === 0 && (
          <div className="flex flex-col items-center gap-4 rounded-2xl border border-dashed px-6 py-14 text-center">
            <FolderSync className="size-8 text-muted-foreground" />
            <div className="space-y-1">
              <p className="text-lg font-semibold">No folders backed up yet</p>
              <p className="max-w-sm text-sm text-muted-foreground">
                Add your Pictures folder, a camera import folder, or anything you want kept safe.
              </p>
            </div>
            <Button onClick={add}>
              <Plus /> Add a folder
            </Button>
          </div>
        )}

        {supported && sources.length > 0 && (
          <ul className="overflow-hidden rounded-2xl border bg-card">
            {sources.map((src) => (
              <SourceRow key={src.id} src={src} st={status[src.id]} />
            ))}
          </ul>
        )}

        <div className="flex gap-3 rounded-2xl bg-accent/60 p-5 text-sm">
          <Smartphone className="size-5 shrink-0 text-primary" />
          <p className="text-accent-foreground">
            {platform === "old-app" ? (
              <>
                <span className="font-semibold">Update the app to back up this phone.</span> This version of the Tele-Shelf app was
                built before phone backup.{" "}
                <a href={APK_URL} className="font-medium text-primary transition-colors hover:text-primary/80">
                  Download the latest app
                </a>{" "}
                and install it over this one.
              </>
            ) : (
              <>
                <span className="font-semibold">Phone camera backup</span> needs the{" "}
                <a href={APK_URL} className="font-medium text-primary transition-colors hover:text-primary/80">
                  Tele-Shelf Android app
                </a>
                . A website can&apos;t see your phone&apos;s photo folders.
              </>
            )}
          </p>
        </div>
      </div>
    </div>
  );
}

function SourceRow({ src, st }: { src: BackupSource; st?: { permission: string; scanning: boolean; error: string | null } }) {
  const needsAccess = st && st.permission !== "granted";
  const router = useRouter();

  // Files › Backup › <name> (created if nothing has been uploaded yet).
  async function open() {
    try {
      const { folderId } = await api.ensureFolderPath(null, [BACKUP_ROOT, src.name]);
      router.push(`/files?f=${folderId}`);
    } catch (e) {
      toast.error("Couldn't open the folder", { description: (e as Error).message });
    }
  }

  async function remove() {
    const ok = await confirmDialog({
      title: `Stop backing up “${src.name}”?`,
      description: `Files already uploaded stay in Files › ${BACKUP_ROOT} › ${src.name}. Nothing on your computer changes.`,
      action: "Stop backup",
      destructive: true,
    });
    if (ok) await removeSource(src.id);
  }

  return (
    <li className="flex flex-wrap items-center gap-3 border-b px-4 py-3 last:border-b-0">
      <FolderSync className="size-5 shrink-0 text-primary" />
      <div className="min-w-0 flex-1">
        <button
          type="button"
          onClick={open}
          className="block max-w-full truncate text-left font-semibold hover:text-primary"
          title={`Open Files › ${BACKUP_ROOT} › ${src.name}`}
        >
          {src.name}
        </button>
        <p className="text-sm text-muted-foreground" role="status">
          {st?.scanning ? (
            <span className="inline-flex items-center gap-1.5">
              <Loader2 className="size-3.5 animate-spin" /> Looking for new files…
            </span>
          ) : st?.error ? (
            <span className="text-destructive">{st.error}</span>
          ) : needsAccess ? (
            "Paused: the browser needs your permission again."
          ) : (
            <>
              Checked {ago(src.lastScanAt)}
              {src.lastScanAt ? ` · ${src.lastQueued ? `${plural(src.lastQueued, "new file")} queued` : "up to date"}` : ""}
            </>
          )}
        </p>
        <label className="mt-1.5 flex w-fit items-center gap-2 text-sm">
          <Checkbox checked={src.mediaOnly} onCheckedChange={(v) => void setMediaOnly(src.id, v === true)} />
          Photos and videos only
        </label>
      </div>
      {needsAccess ? (
        <Button onClick={() => void resumeSource(src.id)}>Resume</Button>
      ) : (
        <Button variant="outline" onClick={() => void scanSource(src.id)} disabled={st?.scanning}>
          Check now
        </Button>
      )}
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button size="icon-sm" variant="ghost" aria-label={`Options for ${src.name}`} />}>
          <MoreVertical />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onClick={open}>
            <FolderSync /> Open in Files
          </DropdownMenuItem>
          <DropdownMenuItem variant="destructive" onClick={remove}>
            <Trash2 /> Stop backing up
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  );
}
