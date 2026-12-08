// The app shell renders pages only after the browser connects to Telegram,
// so they can't be prerendered for instant-navigation validation.
export const instant = false;

import { SettingsView } from "@/components/settings/settings-view";

export default function SettingsPage() {
  return <SettingsView />;
}
