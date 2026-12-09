"use client";

import { useState } from "react";
import { Check, ChevronDown, ChevronUp, CircleAlert, Copy, LockKeyhole, RotateCcw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { formatBytes } from "@/lib/format";
import { useUploads, type UploadItem } from "@/stores/uploads";

const LABEL: Record<UploadItem["status"], string> = {
  queued: "Waiting",
  hashing: "Checking",
  uploading: "Uploading",
  saving: "Saving",
  done: "Uploaded",
  duplicate: "Already stored",
  error: "Failed",
  cancelled: "Cancelled",
};
const ACTIVE: UploadItem["status"][] = ["queued", "hashing", "uploading", "saving"];
const MAX_SHOWN = 100;

/** Weight of each item in the overall bar: checking counts a little, uploading most. */
function overall(i: UploadItem) {
  if (i.status === "hashing") return i.progress * 0.1;
  if (i.status === "uploading") return 0.1 + i.progress * 0.85;
  if (i.status === "saving") return 0.95;
  return ACTIVE.includes(i.status) ? 0 : 1;
}

export function UploadPanel() {
  const { items, cancel, retry, clearFinished } = useUploads();
  const [open, setOpen] = useState(true);
  if (!items.length) return null;

  const active = items.filter((i) => ACTIVE.includes(i.status));
  const failed = items.filter((i) => i.status === "error").length;
  const finished = items.length - active.length;
  // A first backup can queue thousands of files: show the busy ones first, and only some.
  const visible = [...active.filter((i) => i.status !== "queued"), ...items.filter((i) => i.status === "error"), ...active.filter((i) => i.status === "queued"), ...items.filter((i) => !ACTIVE.includes(i.status) && i.status !== "error")].slice(0, MAX_SHOWN);
  const pct = Math.round((items.reduce((n, i) => n + overall(i), 0) / items.length) * 100);
  const title = active.length
    ? `Uploading ${finished + 1} of ${items.length}`
    : failed
      ? `${failed} upload${failed > 1 ? "s" : ""} failed`
      : "Uploads complete";

  return (
    <section
      aria-label="Uploads"
      className="fixed inset-x-2 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-40 overflow-hidden rounded-2xl bg-popover text-popover-foreground shadow-xl ring-1 ring-foreground/10 md:inset-x-auto md:right-6 md:bottom-6 md:w-96"
    >
      <div className="flex items-center gap-2 py-2 pr-2 pl-4">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold" aria-live="polite">
            {title}
          </p>
          {active.length > 0 && <p className="text-xs text-muted-foreground tabular-nums">{pct}% overall</p>}
        </div>
        <Button size="icon-sm" variant="ghost" onClick={() => setOpen((o) => !o)} aria-label={open ? "Collapse" : "Expand"}>
          {open ? <ChevronDown /> : <ChevronUp />}
        </Button>
        {!active.length && (
          <Button size="icon-sm" variant="ghost" onClick={clearFinished} aria-label="Close">
            <X />
          </Button>
        )}
      </div>
      {active.length > 0 && (
        <div className="h-1 bg-muted" aria-hidden>
          <div className="h-full bg-primary transition-[width] duration-300" style={{ width: `${pct}%` }} />
        </div>
      )}
      {open && (
        <ul className="max-h-[min(18rem,45vh)] overflow-y-auto border-t py-1">
          {visible.map((i) => (
            <li key={i.id} className="flex items-center gap-3 px-4 py-2">
              <StatusIcon item={i} />
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-1.5 text-sm">
                  <span className="truncate" title={i.file.name}>
                    {i.file.name}
                  </span>
                  {i.space === "vault" && <LockKeyhole className="size-3 shrink-0 text-muted-foreground" aria-label="Locked Folder" />}
                </p>
                <p className={cn("truncate text-xs text-muted-foreground", i.status === "error" && "text-destructive")}>
                  {LABEL[i.status]}
                  {i.status === "uploading" && ` ${Math.round(i.progress * 100)}%`}
                  {i.status === "uploading" && i.bytesPerSec ? ` · ${formatBytes(i.bytesPerSec)}/s` : ""}
                  {i.error ? `: ${i.error}` : ""}
                  {!ACTIVE.includes(i.status) && i.status !== "error" ? ` · ${formatBytes(i.file.size)}` : ""}
                </p>
                {(i.status === "uploading" || i.status === "hashing") && (
                  <div className="mt-1 h-1 overflow-hidden rounded-full bg-muted" aria-hidden>
                    <div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${Math.round(i.progress * 100)}%` }} />
                  </div>
                )}
              </div>
              {["queued", "hashing", "uploading"].includes(i.status) && (
                <Button size="icon-sm" variant="ghost" onClick={() => cancel(i.id)} aria-label={`Cancel ${i.file.name}`}>
                  <X />
                </Button>
              )}
              {["error", "cancelled"].includes(i.status) && (
                <Button size="icon-sm" variant="ghost" onClick={() => retry(i.id)} aria-label={`Retry ${i.file.name}`}>
                  <RotateCcw />
                </Button>
              )}
            </li>
          ))}
          {items.length > visible.length && (
            <li className="px-4 py-2 text-xs text-muted-foreground">and {items.length - visible.length} more waiting…</li>
          )}
        </ul>
      )}
    </section>
  );
}

function StatusIcon({ item }: { item: UploadItem }) {
  const base = "flex size-7 shrink-0 items-center justify-center rounded-full";
  if (item.status === "done")
    return (
      <span className={cn(base, "bg-accent text-accent-foreground")}>
        <Check className="size-4" />
      </span>
    );
  if (item.status === "duplicate")
    return (
      <span className={cn(base, "bg-muted text-muted-foreground")}>
        <Copy className="size-3.5" />
      </span>
    );
  if (item.status === "error")
    return (
      <span className={cn(base, "bg-destructive/10 text-destructive")}>
        <CircleAlert className="size-4" />
      </span>
    );
  if (item.status === "cancelled")
    return (
      <span className={cn(base, "bg-muted text-muted-foreground")}>
        <X className="size-4" />
      </span>
    );
  return (
    <span className={cn(base, "border-2 border-muted")} aria-hidden>
      <span className={cn("size-2 rounded-full bg-primary", item.status !== "queued" && "animate-pulse")} />
    </span>
  );
}
