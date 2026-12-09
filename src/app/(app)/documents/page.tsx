// The app shell renders pages only after the browser connects to Telegram,
// so they can't be prerendered for instant-navigation validation.
export const instant = false;

import { Suspense } from "react";
import { DocumentsView } from "@/components/collections/documents-view";

export default function Page() {
  return (
    <Suspense>
      <DocumentsView />
    </Suspense>
  );
}
