"use client";

import { useRef } from "react";
import { ImagePlus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { MediaTimeline } from "@/components/media/media-timeline";
import { useUploads } from "@/stores/uploads";

const FILTER = { archived: "exclude" } as const;

export function PhotosView() {
  const addUploads = useUploads((s) => s.add);
  const fileInput = useRef<HTMLInputElement>(null);
  const upload = () => fileInput.current?.click();

  return (
    <>
      <MediaTimeline
        title="Photos"
        filter={FILTER}
        scrubber
        headerActions={
          <Button onClick={upload}>
            <ImagePlus /> <span className="hidden sm:inline">Upload</span>
          </Button>
        }
        empty={{
          icon: <ImagePlus />,
          title: "Your photos will show up here",
          body: "Every photo and video you upload, in any folder, lands on this timeline by the date it was taken.",
          action: (
            <Button onClick={upload}>
              <ImagePlus /> Upload photos
            </Button>
          ),
        }}
      />
      <input
        ref={fileInput}
        type="file"
        accept="image/*,video/*"
        multiple
        hidden
        onChange={(e) => {
          if (e.target.files?.length) {
            addUploads(Array.from(e.target.files).map((file) => ({ file })), null);
            toast("Uploading to Files", { description: "Photos and videos appear here when they finish." });
          }
          e.target.value = "";
        }}
      />
    </>
  );
}
