"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Download, Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAppSession } from "@/components/layout/app-session";
import { useBackToClose } from "@/components/common/use-back-to-close";
import { decryptThumb, plainBlob, storedBytes } from "@/lib/files/file-io";
import { loadThumbnail } from "@/lib/media/thumb-loader";
import { fileKind, formatBytes, formatDate, PREVIEW_LIMIT } from "@/lib/format";
import type { FileDTO } from "@/types";

type Props = {
  files: FileDTO[]; // navigable list (only previewable files)
  index: number;
  onIndexChange: (i: number) => void;
  onClose: () => void;
  onDownload?: (file: FileDTO) => void;
};

export function PreviewDialog({ files, index, onIndexChange, onClose, onDownload }: Props) {
  const file = files[index];
  const touchX = useRef<number | null>(null);
  const hasPrev = index > 0;
  const hasNext = index < files.length - 1;
  useBackToClose(onClose); // the phone's Back button closes the photo, not the page

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowLeft" && hasPrev) onIndexChange(index - 1);
      else if (e.key === "ArrowRight" && hasNext) onIndexChange(index + 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, onIndexChange, index, hasPrev, hasNext]);

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-black/95"
      role="dialog"
      aria-modal="true"
      aria-label={file.name}
      onTouchStart={(e) => (touchX.current = e.touches[0].clientX)}
      onTouchEnd={(e) => {
        if (touchX.current === null) return;
        const dx = e.changedTouches[0].clientX - touchX.current;
        touchX.current = null;
        if (dx > 60 && hasPrev) onIndexChange(index - 1);
        else if (dx < -60 && hasNext) onIndexChange(index + 1);
      }}
    >
      <div className="flex items-center gap-2 p-3 text-white">
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm">{file.name}</div>
          <div className="text-xs text-white/60">
            {formatDate(file.takenAt ?? file.createdAt)} · {formatBytes(file.size)}
            {files.length > 1 ? ` · ${index + 1} / ${files.length}` : ""}
          </div>
        </div>
        {onDownload && (
          <Button size="icon" variant="ghost" className="text-white hover:bg-white/10" onClick={() => onDownload(file)} aria-label="Download">
            <Download />
          </Button>
        )}
        <Button size="icon" variant="ghost" className="text-white hover:bg-white/10" onClick={onClose} aria-label="Close">
          <X />
        </Button>
      </div>

      <div className="relative flex min-h-0 flex-1 items-center justify-center p-3" onClick={(e) => e.target === e.currentTarget && onClose()}>
        {/* keyed: switching files remounts it, which resets its loading state */}
        <PreviewMedia key={file.id} file={file} />

        {hasPrev && (
          <Button
            size="icon-lg"
            variant="ghost"
            className="absolute left-2 hidden text-white hover:bg-white/10 md:flex"
            onClick={() => onIndexChange(index - 1)}
            aria-label="Previous"
          >
            <ChevronLeft />
          </Button>
        )}
        {hasNext && (
          <Button
            size="icon-lg"
            variant="ghost"
            className="absolute right-2 hidden text-white hover:bg-white/10 md:flex"
            onClick={() => onIndexChange(index + 1)}
            aria-label="Next"
          >
            <ChevronRight />
          </Button>
        )}
      </div>
    </div>
  );
}

function PreviewMedia({ file }: { file: FileDTO }) {
  const { peer } = useAppSession();
  const [url, setUrl] = useState<string | null>(null);
  const [placeholder, setPlaceholder] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const kind = fileKind(file.mimeType);
  const tooBig = Number(file.size) > PREVIEW_LIMIT;

  useEffect(() => {
    const controller = new AbortController();
    let objectUrl: string | null = null;
    void loadThumbnail(file.id, file.thumbMsgId, file.encrypted ? (b) => decryptThumb(file, b) : undefined).then((u) => !controller.signal.aborted && setPlaceholder(u));
    if (!tooBig) {
      (async () => {
        try {
          const blob = await plainBlob(peer, file, (n) => setLoaded((l) => l + n), controller.signal);
          objectUrl = URL.createObjectURL(blob);
          setUrl(objectUrl);
        } catch (e) {
          if (!controller.signal.aborted) setError((e as Error).message);
        }
      })();
    }
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [file, peer, tooBig]);

  if (error) return <p className="text-sm text-red-300">{error}</p>;
  if (tooBig) return <p className="text-sm text-white/80">Too large to preview ({formatBytes(file.size)}). Download it instead.</p>;

  if (!url) {
    return (
      <>
        {placeholder && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={placeholder} alt="" className="max-h-full max-w-full object-contain opacity-60 blur-sm" />
        )}
        <div className="absolute bottom-6 flex items-center gap-2 rounded-full bg-black/60 px-3 py-1.5 text-xs text-white/90">
          <Loader2 className="size-3.5 animate-spin" />
          {Math.round((loaded / Math.max(1, storedBytes(file))) * 100)}% of {formatBytes(file.size)}
        </div>
      </>
    );
  }

  if (kind === "image") {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={url} alt={file.name} className="max-h-full max-w-full object-contain" />;
  }
  if (kind === "video") return <video src={url} controls autoPlay playsInline className="max-h-full max-w-full" />;
  if (kind === "audio") return <audio src={url} controls autoPlay />;
  return <iframe src={url} title={file.name} className="h-full w-full max-w-4xl rounded bg-white" />;
}
