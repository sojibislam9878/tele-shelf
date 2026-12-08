// The app shell renders pages only after the browser connects to Telegram,
// so they can't be prerendered for instant-navigation validation.
export const instant = false;

import { LockKeyhole } from "lucide-react";

export default function VaultPage() {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-2 p-6 text-center text-sm text-muted-foreground">
      <LockKeyhole className="size-8" />
      <p className="font-medium text-foreground">Vault is coming in Phase 2</p>
      <p>End-to-end encrypted storage for documents like your NID or passport.</p>
    </div>
  );
}
