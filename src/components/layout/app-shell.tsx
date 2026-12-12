"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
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
import { DialogHost } from "@/components/common/dialogs";
import { Wordmark } from "@/components/common/wordmark";

import { COLLECTIONS_NAV, MAIN_NAV, MOBILE_NAV, ADMIN_NAV, SETTINGS_NAV, STORAGE_NAV, type NavItem } from "./nav";
import { canAdmin } from "@/components/admin/admin-frame";
import { setPlaceScanContext } from "@/lib/media/place-scan";
import { setFaceScanContext } from "@/lib/media/face-scan";
import { startAutoBackup } from "@/lib/backup/backup";
import { startPhoneBackup } from "@/lib/backup/phone-backup";
import { useTabSwipe } from "./use-tab-swipe";
import { purgeExpired } from "@/lib/files/bin";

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

type BootState = { status: "loading"; message: string } | { status: "error"; message: string } | { status: "ready"; session: AppSession };

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [boot, setBoot] = useState<BootState>({ status: "loading", message: "Loading your account…" });
  const swipe = useTabSwipe(MOBILE_NAV);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { user, peer } = await bootstrap((message) => !cancelled && setBoot({ status: "loading", message }));
        if (cancelled) return;
        setThumbPeer(peer);
        setBackfillPeer(peer);
        setPlaceScanContext(peer, () => {
          void queryClient.invalidateQueries({ queryKey: ["places"] });
          void queryClient.invalidateQueries({ queryKey: ["collections"] });
        });
        setFaceScanContext(peer, () => {
          void queryClient.invalidateQueries({ queryKey: ["people"] });
          void queryClient.invalidateQueries({ queryKey: ["collections"] });
        });
        setUploadContext({
          peer,
          onSaved: (space, folderId) => {
            void queryClient.invalidateQueries({ queryKey: ["folder", space, folderId] });
            void queryClient.invalidateQueries({ queryKey: ["folders-all", space] });
            if (space === "files") {
              void queryClient.invalidateQueries({ queryKey: ["gallery"] });
              void queryClient.invalidateQueries({ queryKey: ["collections"] });
              void queryClient.invalidateQueries({ queryKey: ["places"] });
            }
          },
        });
        setBoot({ status: "ready", session: { user, peer } });
        void startAutoBackup();
        void startPhoneBackup();
        void purgeExpired(peer);
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) {
          router.replace("/login");
          return;
        }
        if (e instanceof ApiError && e.code === "access_limited") return; // the API client is moving to /pending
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
      <main className="flex min-h-screen flex-col items-center justify-center gap-6 p-4 text-sm text-muted-foreground">
        <Wordmark size="lg" />
        {boot.status === "loading" ? (
          <p className="flex items-center gap-2" role="status">
            <Loader2 className="size-4 animate-spin" />
            {boot.message}
          </p>
        ) : (
          <div className="flex flex-col items-center gap-3 text-center">
            <p className="text-destructive">Couldn&apos;t start: {boot.message}</p>
            <Button variant="outline" onClick={() => window.location.reload()}>
              Try again
            </Button>
          </div>
        )}
      </main>
    );
  }

  const { user } = boot.session;
  const isActive = (href: string) => pathname === href || pathname.startsWith(`${href}/`);

  return (
    <AppSessionContext value={boot.session}>
      <a
        href="#content"
        className="sr-only z-50 rounded-full bg-primary px-4 py-2 text-primary-foreground focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Skip to content
      </a>
      <div className="flex min-h-screen">
        {/* Desktop rail */}
        <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col py-5 md:flex">
          <Link href="/photos" className="mb-6 px-6" aria-label="Tele-Shelf home">
            <Wordmark />
          </Link>
          <nav className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto px-3" aria-label="Main">
            {MAIN_NAV.map((item) => (
              <RailLink key={item.href} item={item} active={isActive(item.href)} />
            ))}
            <p className="px-4 pt-5 pb-1.5 text-sm font-semibold text-muted-foreground">Collections</p>
            {COLLECTIONS_NAV.map((item) => (
              <RailLink key={item.href} item={item} active={isActive(item.href)} />
            ))}
            <hr className="mx-4 my-3" />
            {STORAGE_NAV.map((item) => (
              <RailLink key={item.href} item={item} active={isActive(item.href)} />
            ))}
          </nav>
          <div className="flex flex-col gap-1 px-3 pt-3">
            {canAdmin(user) && <RailLink item={ADMIN_NAV} active={isActive(ADMIN_NAV.href)} />}
            <RailLink item={SETTINGS_NAV} active={isActive(SETTINGS_NAV.href)} />
            <p className="truncate px-4 pt-1 text-xs text-muted-foreground">
              Signed in as {user.firstName ?? (user.username ? `@${user.username}` : "you")}
            </p>
          </div>
        </aside>

        <main
          id="content"
          className={cn("min-w-0 flex-1 pb-[calc(4.5rem+env(safe-area-inset-bottom))] md:pb-0", swipe.slideClass)}
          onTouchStart={swipe.onTouchStart}
          onTouchEnd={swipe.onTouchEnd}
        >
          {children}
        </main>

        {/* Mobile bottom bar */}
        <nav
          aria-label="Main"
          className="fixed inset-x-0 bottom-0 z-30 flex border-t bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
        >
          {MOBILE_NAV.map(({ href, label, icon: Icon, matches }) => {
            const active = isActive(href) || !!matches?.some(isActive);
            return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex h-[4.5rem] min-w-0 flex-1 flex-col items-center justify-center gap-1 text-[0.7rem] text-muted-foreground",
                active && "font-semibold text-foreground",
              )}
            >
              <span
                className={cn(
                  "flex h-8 w-12 items-center justify-center rounded-full transition-colors",
                  active && "bg-accent text-accent-foreground",
                )}
              >
                <Icon className="size-5" />
              </span>
              {label}
            </Link>
            );
          })}
        </nav>
      </div>
      <UploadPanel />
      <DialogHost />
    </AppSessionContext>
  );
}

function RailLink({ item: { href, label, icon: Icon }, active }: { item: NavItem; active: boolean }) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex min-h-11 shrink-0 items-center gap-3 rounded-full px-4 py-2 text-[0.95rem] leading-tight text-muted-foreground transition-colors hover:bg-muted hover:text-foreground",
        active && "bg-accent font-semibold text-accent-foreground hover:bg-accent hover:text-accent-foreground",
      )}
    >
      <Icon className="size-5 shrink-0" />
      {label}
    </Link>
  );
}
