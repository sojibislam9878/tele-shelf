// The app shell renders pages only after the browser connects to Telegram,
// so they can't be prerendered for instant-navigation validation.
export const instant = false;

import { Suspense } from "react";
import { PlacesView } from "@/components/places/places-view";

export default function Page() {
  return (
    <Suspense>
      <PlacesView />
    </Suspense>
  );
}
