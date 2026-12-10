"use client";

import { useState } from "react";
import Link from "next/link";
import { Lock, LockKeyhole, LogOut, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useAppSession } from "@/components/layout/app-session";
import { canAdmin } from "@/components/admin/admin-frame";
import { api } from "@/lib/api/client";
import { telegramLogout } from "@/lib/telegram/client";
import { STORAGE_CHANNEL_TITLE } from "@/lib/telegram/channel";
import { PageHeader } from "@/components/common/page-header";
import { confirmDialog } from "@/components/common/dialogs";
import { useVault } from "@/stores/vault";

export function SettingsView() {
  const { user } = useAppSession();
  const [signingOut, setSigningOut] = useState(false);

  async function signOut() {
    const ok = await confirmDialog({
      title: "Sign out?",
      description: "This also ends Tele-Shelf's Telegram session in this browser. Your files stay in Telegram.",
      action: "Sign out",
      destructive: true,
    });
    if (!ok) return;
    setSigningOut(true);
    await telegramLogout();
    await api.logout().catch(() => {});
    // Full reload on purpose: drops the in-memory GramJS client and all cached state.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.assign("/login");
  }

  return (
    <div>
      <PageHeader title="Settings" />
      <div className="max-w-2xl space-y-4 px-4 pb-10 md:px-8">
      <Card>
        <CardHeader>
          <CardTitle>Account</CardTitle>
          <CardDescription>Your files are stored in the private Telegram channel “{STORAGE_CHANNEL_TITLE}”.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          <Row label="Name" value={user.firstName ?? "-"} />
          <Row label="Username" value={user.username ? `@${user.username}` : "-"} />
          <Row label="Telegram ID" value={user.telegramId} />
          <Row label="Role" value={user.isOwner ? "Owner" : user.role === "ADMIN" ? "Admin" : "User"} />
          <p className="text-xs text-muted-foreground">
            Keep your Telegram account active. Telegram deletes accounts after a period of inactivity (6 months by default), and
            your files would be lost with it.
          </p>
          <Button variant="destructive" onClick={signOut} disabled={signingOut}>
            <LogOut /> {signingOut ? "Signing out…" : "Sign out"}
          </Button>
        </CardContent>
      </Card>

      <VaultCard />
      {canAdmin(user) && (
        <Card>
          <CardHeader>
            <CardTitle>Admin</CardTitle>
            <CardDescription>People, invites and usage numbers for everyone on Tele-Shelf.</CardDescription>
          </CardHeader>
          <CardContent>
            <Button nativeButton={false} render={<Link href="/admin" />}>
              <ShieldCheck /> Open admin dashboard
            </Button>
          </CardContent>
        </Card>
      )}
      </div>
    </div>
  );
}

function VaultCard() {
  const status = useVault((s) => s.status);
  const lock = useVault((s) => s.lock);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Locked Folder</CardTitle>
        <CardDescription>
          Encrypted on this device before upload. It locks itself after 10 minutes without activity.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-wrap gap-2">
        {status === "unlocked" ? (
          <Button variant="outline" onClick={lock}>
            <Lock /> Lock now
          </Button>
        ) : null}
        <Button variant="outline" nativeButton={false} render={<Link href="/vault" />}>
          <LockKeyhole /> {status === "none" ? "Set up Locked Folder" : "Open Locked Folder"}
        </Button>
      </CardContent>
    </Card>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4">
      <span className="text-muted-foreground">{label}</span>
      <span className="truncate font-semibold">{value}</span>
    </div>
  );
}
