"use client";

import { FolderSync, ImageIcon, Info, Loader2, RefreshCw, Wifi } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { plural } from "@/components/files/bulk-actions";
import { BACKUP_ROOT } from "@/lib/backup/backup";
import {
  openAppSettings,
  refreshFolders,
  requestAccess,
  scan,
  setFolder,
  setWifiOnly,
  usePhoneBackup,
} from "@/lib/backup/phone-backup";

function ago(ts: number | null) {
  if (!ts) return "not yet";
  const min = Math.round((Date.now() - ts) / 60000);
  if (min < 1) return "just now";
  if (min < 60) return `${min} min ago`;
  return new Date(ts).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

/** Backup page inside the Android app: pick phone folders to back up. */
export function PhoneBackupSection() {
  const s = usePhoneBackup();
  const chosen = Object.keys(s.folders).length;

  async function allow() {
    try {
      const access = await requestAccess();
      if (access !== "granted") toast.error("Tele-Shelf still can't see your photos", { description: "Choose “Allow all” when Android asks." });
    } catch (e) {
      toast.error("Couldn't ask for access", { description: (e as Error).message });
    }
  }

  return (
    <div className="space-y-6">
      <p className="text-[0.95rem] text-muted-foreground">
        Pick the folders on this phone to back up. While Tele-Shelf is open, it checks them when you open the app, when you come
        back to it, and every 10 minutes, and uploads anything new to{" "}
        <span className="font-semibold text-foreground">Files › {BACKUP_ROOT}</span>. Nothing on your phone is changed or deleted.
      </p>

      {s.access !== null && s.access !== "granted" && (
        <div className="flex gap-3 rounded-2xl border bg-card p-5">
          <ImageIcon className="size-5 shrink-0 text-primary" />
          <div className="space-y-3 text-sm">
            <div className="space-y-1">
              <p className="font-semibold">Allow access to your photos and videos</p>
              <p className="text-muted-foreground">
                {s.access === "denied"
                  ? "Android is blocking access. Open settings, then Permissions › Photos and videos › Allow all."
                  : "Tele-Shelf needs to see your photo folders to back them up. It only reads them."}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {s.access === "denied" ? (
                <>
                  <Button onClick={() => void openAppSettings()}>Open settings</Button>
                  <Button variant="outline" onClick={() => void refreshFolders()}>
                    I&apos;ve allowed it
                  </Button>
                </>
              ) : (
                <Button onClick={() => void allow()}>Allow access</Button>
              )}
            </div>
          </div>
        </div>
      )}

      {s.access === "granted" && (
        <>
          <div className="flex flex-wrap items-center gap-3 rounded-2xl border bg-card px-4 py-3">
            <FolderSync className="size-5 shrink-0 text-primary" />
            <p className="min-w-0 flex-1 text-sm" role="status">
              {!chosen ? (
                <span className="text-muted-foreground">Pick at least one folder below.</span>
              ) : s.scanning ? (
                <span className="inline-flex items-center gap-1.5">
                  <Loader2 className="size-3.5 animate-spin" /> Looking for new photos…
                </span>
              ) : s.waiting ? (
                <>
                  <span className="font-semibold">{plural(s.waiting, "file")} to back up</span>
                  {s.paused && <span className="text-muted-foreground"> · {s.paused}</span>}
                </>
              ) : (
                <>
                  <span className="font-semibold">Up to date</span>
                  <span className="text-muted-foreground"> · checked {ago(s.lastScanAt)}</span>
                </>
              )}
            </p>
            <Button variant="outline" onClick={() => void refreshFolders().then(() => scan())} disabled={s.scanning || !chosen}>
              <RefreshCw /> Check now
            </Button>
          </div>

          <label className="flex w-fit items-center gap-2 text-sm">
            <Checkbox checked={s.wifiOnly} onCheckedChange={(v) => void setWifiOnly(v === true)} />
            <Wifi className="size-4 text-muted-foreground" /> Only back up on Wi-Fi
          </label>

          {s.available.length === 0 ? (
            <p className="text-sm text-muted-foreground">No photo or video folders found on this phone.</p>
          ) : (
            <ul className="overflow-hidden rounded-2xl border bg-card" aria-label="Phone folders">
              {s.available.map((f) => {
                const on = !!s.folders[f.id];
                return (
                  <li key={f.id} className="border-b last:border-b-0">
                    <label className="flex cursor-pointer items-center gap-3 px-4 py-3">
                      <Checkbox checked={on} onCheckedChange={(v) => void setFolder(f, v === true)} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold">{f.name}</span>
                        <span className="block truncate text-sm text-muted-foreground">
                          {plural(f.count, "item")}
                          {f.path ? ` · ${f.path.replace(/\/$/, "")}` : ""}
                        </span>
                      </span>
                      {on && <span className="shrink-0 text-sm font-medium text-primary">Backing up</span>}
                    </label>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}

      {s.error && <p className="text-sm text-destructive">{s.error}</p>}

      <div className="flex gap-3 rounded-2xl bg-accent/60 p-5 text-sm">
        <Info className="size-5 shrink-0 text-primary" />
        <p className="text-accent-foreground">
          Backup runs only while Tele-Shelf is open. For a big first backup, keep the app open with the screen on. Backup with the
          app closed comes with the full Android app.
        </p>
      </div>
    </div>
  );
}
