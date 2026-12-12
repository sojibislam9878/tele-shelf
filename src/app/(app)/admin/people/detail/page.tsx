// The app shell renders pages only after the browser connects to Telegram,
// so they can't be prerendered for instant-navigation validation.
export const instant = false;

import { Suspense } from "react";
import { PersonDetailFromUrl } from "@/components/admin/person-detail";

// /admin/people/detail?id=<user id>. A query parameter, not a [id] segment: the app shell
// reads the path, which a dynamic segment would make unknown at build time.
export default function AdminPersonPage() {
  return (
    <Suspense>
      <PersonDetailFromUrl />
    </Suspense>
  );
}
