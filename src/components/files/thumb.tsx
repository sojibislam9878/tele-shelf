"use client";

import { useEffect, useRef, useState } from "react";
import { File as FileIcon, FileAudio, FileImage, FileText, FileVideo } from "lucide-react";
import { cn } from "@/lib/utils";
import { fileKind } from "@/lib/format";
import { KIND_COLORS } from "@/lib/colors";
import { loadThumbnail } from "@/lib/media/thumb-loader";
import { canBackfill, requestBackfill } from "@/lib/media/thumb-backfill";
import { decryptThumb } from "@/lib/files/file-io";
import type { FileDTO } from "@/types";

const KIND_ICON = { image: FileImage, video: FileVideo, audio: FileAudio, pdf: FileText, other: FileIcon };

/**
 * Lazy thumbnail: loads when scrolled into view. If the file has no
 * thumbnail yet, asks the backfill queue to make one.
 */
export function Thumb({ file, className, iconClassName }: { file: FileDTO; className?: string; iconClassName?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [url, setUrl] = useState<string | null>(null);
  const [thumbMsgId, setThumbMsgId] = useState(file.thumbMsgId);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([entry]) => entry.isIntersecting && setVisible(true), { rootMargin: "300px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (!visible) return;
    let active = true;
    if (thumbMsgId) {
      void loadThumbnail(file.id, thumbMsgId, file.encrypted ? (b) => decryptThumb(file, b) : undefined).then((u) => active && setUrl(u));
    } else if (canBackfill(file)) {
      void requestBackfill(file).then((r) => active && r && setThumbMsgId(r.thumbMsgId));
    }
    return () => {
      active = false;
    };
  }, [visible, file, thumbMsgId]);

  const kind = fileKind(file.mimeType);
  const Icon = KIND_ICON[kind];
  return (
    <div ref={ref} className={cn("flex items-center justify-center overflow-hidden bg-muted", className)}>
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="" className="size-full object-cover" draggable={false} />
      ) : (
        <Icon className={cn("size-5", KIND_COLORS[kind], iconClassName)} />
      )}
    </div>
  );
}
