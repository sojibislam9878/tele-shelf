// Icon colours. Full class strings (not built dynamically) so Tailwind keeps them.

const FOLDER_COLORS = [
  { icon: "text-sky-500 fill-sky-500/20", tile: "bg-sky-500/12" },
  { icon: "text-amber-500 fill-amber-500/20", tile: "bg-amber-500/12" },
  { icon: "text-emerald-500 fill-emerald-500/20", tile: "bg-emerald-500/12" },
  { icon: "text-violet-500 fill-violet-500/20", tile: "bg-violet-500/12" },
  { icon: "text-rose-500 fill-rose-500/20", tile: "bg-rose-500/12" },
  { icon: "text-orange-500 fill-orange-500/20", tile: "bg-orange-500/12" },
  { icon: "text-teal-500 fill-teal-500/20", tile: "bg-teal-500/12" },
  { icon: "text-fuchsia-500 fill-fuchsia-500/20", tile: "bg-fuchsia-500/12" },
] as const;

/** A stable colour per folder (same folder, same colour, on every device). */
export function folderColor(id: string) {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0;
  return FOLDER_COLORS[Math.abs(h) % FOLDER_COLORS.length];
}

/** Colour by file type, for icons shown when there's no thumbnail. */
export const KIND_COLORS = {
  image: "text-emerald-500",
  video: "text-rose-500",
  audio: "text-violet-500",
  pdf: "text-red-500",
  other: "text-sky-500",
} as const;
