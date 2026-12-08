"use client";

import { useState } from "react";
import { ChevronDown, ChevronUp, RotateCcw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatBytes } from "@/lib/format";
import { useUploads, type UploadItem } from "@/stores/uploads";

const LABEL: Record<UploadItem["status"], string> = {
  queued: "Waiting",
  hashing: "Checking",
  uploading: "Uploading",
  saving: "Saving",
  done: "Done",
  duplicate: "Already stored",
  error: "Failed",
  cancelled: "Cancelled",
};

export function UploadPanel() {
  const { items, cancel, retry, clearFinished } = useUploads();
  const [open, setOpen] = useState(true);
  if (!items.length) return null;

  const active = items.filter((i) => ["queued", "hashing", "uploading", "saving"].includes(i.status)).length;

  return (
    <div className="fixed right-3 bottom-20 z-40 w-[min(24rem,calc(100vw-1.5rem))] rounded-xl border bg-background shadow-lg md:bottom-4">
      <div className="flex items-center justify-between border-b px-3 py-2">
        <span className="text-sm font-medium">{active ? `Uploading ${active} file${active > 1 ? "s" : ""}` : "Uploads finished"}</span>
        <div className="flex gap-1">
          {!active && (
            <Button size="xs" variant="ghost" onClick={clearFinished}>
              Clear
            </Button>
          )}
          <Button size="icon-xs" variant="ghost" onClick={() => setOpen((o) => !o)} aria-label={open ? "Collapse" : "Expand"}>
            {open ? <ChevronDown /> : <ChevronUp />}
          </Button>
        </div>
      </div>
      {open && (
        <ul className="max-h-72 divide-y overflow-y-auto">
          {items.map((i) => (
            <li key={i.id} className="space-y-1 px-3 py-2">
              <div className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate text-sm" title={i.file.name}>
                  {i.file.name}
                </span>
                {["queued", "hashing", "uploading"].includes(i.status) && (
                  <Button size="icon-xs" variant="ghost" onClick={() => cancel(i.id)} aria-label="Cancel">
                    <X />
                  </Button>
                )}
                {["error", "cancelled"].includes(i.status) && (
                  <Button size="icon-xs" variant="ghost" onClick={() => retry(i.id)} aria-label="Retry">
                    <RotateCcw />
                  </Button>
                )}
              </div>
              <div className="h-1.5 overflow-hidden rounded bg-muted">
                <div
                  className={i.status === "error" ? "h-full bg-destructive" : "h-full bg-primary transition-[width]"}
                  style={{ width: `${Math.round(i.progress * 100)}%` }}
                />
              </div>
              <div className="flex justify-between text-xs text-muted-foreground">
                <span className={i.status === "error" ? "text-destructive" : undefined}>
                  {LABEL[i.status]}
                  {i.error ? `: ${i.error}` : ""}
                </span>
                <span>
                  {i.status === "uploading" && i.bytesPerSec ? `${formatBytes(i.bytesPerSec)}/s · ` : ""}
                  {formatBytes(i.file.size)}
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
