"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { FolderClosed, Images, Loader2, LockKeyhole, Settings } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { api, ApiError } from "@/lib/api/client";
import { getAuthorizedClient } from "@/lib/telegram/client";
import { findOrCreateStorageChannel, storagePeer } from "@/lib/telegram/channel";
import { setUploadContext } from "@/stores/uploads";
import { setThumbPeer } from "@/lib/media/thumb-loader";
import { setBackfillPeer } from "@/lib/media/thumb-backfill";
import { AppSessionContext, type AppSession } from "./app-session";
import { UploadPanel } from "@/components/upload/upload-panel";

const NAV = [
  { href: "/files", label: "Files", icon: FolderClosed },
  { href: "/gallery", label: "Gallery", icon: Images },
  { href: "/vault", label: "Vault", icon: LockKeyhole },
  { href: "/settings", label: "Settings", icon: Settings },
];

// Module-level so the setup runs once per page load, even when React runs
// effects twice (dev Strict Mode). Two parallel runs could create two channels.
let bootPromise: Promise<AppSession> | null = null;

function bootstrap(progress: (message: string) => void): Promise<AppSession> {
  bootPromise ??= (async () => {
    let { user } = await api.me();
    progress("Connecting to Telegram…");
    const client = await getAuthorizedClient();
    if (!user.storageChannel || !user.storageHash) {
      progress("Setting up your storage channel…");
      const ch = await findOrCreateStorageChannel(client);
      ({ user } = await api.setStorageChannel(ch.id, ch.accessHash));
    }
    return { user, peer: storagePeer({ id: user.storageChannel!, accessHash: user.storageHash! }) };
  })().catch((e) => {
    bootPromise = null; // allow retry
    throw e;
  });
  return bootPromise;
}

type BootState ={ status: "loading"; message: string } | { status: "error"; message: string } | { status: "ready"; session: AppSession };

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [boot, setBoot] = useState<BootState>({ status: "loading", message: "Loading your account…" });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { user, peer } = await bootstrap((message) => !cancelled && setBoot({ status: "loading", message }));
        if (cancelled) return;
        setThumbPeer(peer);
        setBackfillPeer(peer);
        setUploadContext({
          peer,
          onSaved: (folderId) => {
            void queryClient.invalidateQueries({ queryKey: ["folder", folderId] });
            void queryClient.invalidateQueries({ queryKey: ["gallery"] });
          },
        });
        setBoot({ status: "ready", session: { user, peer } });
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) {
          router.replace("/login");
          return;
        }
        if ((e as Error).message === "TG_NOT_AUTHORIZED") {
          // Cookie is valid but this browser has no Telegram session (or it was revoked).
          router.replace("/login?relogin=1");
          return;
        }
        if (!cancelled) setBoot({ status: "error", message: (e as Error).message });
      }
    })();
    return () => {
      cancelled = true;
      setUploadContext(null);
    };
  }, [queryClient, router]);

  if (boot.status !== "ready") {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center gap-3 p-4 text-sm text-muted-foreground">
        {boot.status === "loading" ? (
          <>
            <Loader2 className="size-5 animate-spin" />
            {boot.message}
          </>
        ) : (
          <>
            <p className="text-destructive">Couldn&apos;t start: {boot.message}</p>
            <Button variant="outline" onClick={() => window.location.reload()}>
              Retry
            </Button>
          </>
        )}
      </main>
    );
  }

  const { user } = boot.session;

  return (
    <AppSessionContext value={boot.session}>
      <div className="flex min-h-screen">
        {/* Desktop sidebar */}
        <aside className="hidden w-56 shrink-0 flex-col border-r bg-muted/30 p-3 md:flex">
          <div className="px-2 py-3 text-lg font-semibold">Tele-Shelf</div>
          <nav className="flex flex-col gap-1">
            {NAV.map(({ href, label, icon: Icon }) => (
              <Link
                key={href}
                href={href}
                className={cn(
                  "flex items-center gap-2 rounded-lg px-2 py-2 text-sm hover:bg-muted",
                  pathname.startsWith(href) && "bg-muted font-medium",
                )}
              >
                <Icon className="size-4" />
                {label}
              </Link>
            ))}
          </nav>
          <div className="mt-auto truncate px-2 text-xs text-muted-foreground">
            {user.firstName ?? "You"}
            {user.username ? ` · @${user.username}` : ""}
          </div>
        </aside>

        <main className="min-w-0 flex-1 pb-20 md:pb-0">{children}</main>

        {/* Mobile bottom nav */}
        <nav className="fixed inset-x-0 bottom-0 z-30 flex border-t bg-background md:hidden">
          {NAV.map(({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              className={cn(
                "flex flex-1 flex-col items-center gap-0.5 py-2 text-xs text-muted-foreground",
                pathname.startsWith(href) && "text-foreground font-medium",
              )}
            >
              <Icon className="size-5" />
              {label}
            </Link>
          ))}
        </nav>
      </div>
      <UploadPanel />
    </AppSessionContext>
  );
}
