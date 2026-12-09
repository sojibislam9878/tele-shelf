// The app shell renders pages only after the browser connects to Telegram,
// so they can't be prerendered for instant-navigation validation.
export const instant = false;

import { PhotosView } from "@/components/photos/photos-view";

export default function PhotosPage() {
  return <PhotosView />;
}
