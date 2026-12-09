"use client";

import { useEffect, useState } from "react";
import { UserRound } from "lucide-react";
import { loadThumbnail } from "@/lib/media/thumb-loader";
import { cn } from "@/lib/utils";
import type { FaceBox, FileDTO } from "@/types";

/** A round crop around one face in a photo's thumbnail. */
export function FaceAvatar({ file, box, className }: { file: FileDTO; box: FaceBox; className?: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [size, setSize] = useState<{ W: number; H: number } | null>(null);

  useEffect(() => {
    let active = true;
    void loadThumbnail(file.id, file.thumbMsgId).then((u) => active && setUrl(u));
    return () => {
      active = false;
    };
  }, [file.id, file.thumbMsgId]);

  // Square around the face with some margin, in image pixels, then as % of the avatar.
  let style: React.CSSProperties | undefined;
  if (size) {
    const { W, H } = size;
    const side = Math.max(box.w * W, box.h * H) * 1.7;
    const cx = (box.x + box.w / 2) * W;
    const cy = (box.y + box.h / 2) * H;
    style = {
      width: `${(W / side) * 100}%`,
      maxWidth: "none",
      left: `${(-(cx - side / 2) / side) * 100}%`,
      top: `${(-(cy - side / 2) / side) * 100}%`,
    };
  }

  return (
    <span className={cn("relative block aspect-square overflow-hidden rounded-full bg-muted", className)}>
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={url}
          alt=""
          className={cn("absolute", !size && "invisible")}
          style={style}
          onLoad={(e) => setSize({ W: e.currentTarget.naturalWidth, H: e.currentTarget.naturalHeight })}
          draggable={false}
        />
      ) : (
        <UserRound className="absolute inset-0 m-auto size-1/2 text-muted-foreground" />
      )}
    </span>
  );
}
