// The app shell renders pages only after the browser connects to Telegram,
// so they can't be prerendered for instant-navigation validation.
export const instant = false;

import { BackupView } from "@/components/backup/backup-view";

export default function Page() {
  return <BackupView />;
}
