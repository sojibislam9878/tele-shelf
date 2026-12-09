// The app shell renders pages only after the browser connects to Telegram,
// so they can't be prerendered for instant-navigation validation.
export const instant = false;

import { Suspense } from "react";
import { RecentlyAddedView } from "@/components/collections/simple-views";

export default function Page() {
  return (
    <Suspense>
      <RecentlyAddedView />
    </Suspense>
  );
}
