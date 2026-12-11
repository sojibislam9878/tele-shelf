"use client";

import { useEffect, useState } from "react";
import { CalendarX, Hourglass, Loader2, PauseCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api, ApiError } from "@/lib/api/client";
import { formatDate } from "@/lib/format";
import type { Access } from "@/types";

const POLL_MS = 15_000;

/** Full page load on purpose: the session cookie just changed and the proxy must see it. */
function hardNavigate(path: string) {
  window.location.assign(path);
}

/** Shown to anyone signed in who can't use the app right now: waiting, suspended or expired. */
export function PendingView({ invite = "" }: { invite?: string }) {
  const [name, setName] = useState<string | null>(null);
  const [access, setAccess] = useState<Access>("PENDING");
  const [until, setUntil] = useState<string | null>(null);
  const [code, setCode] = useState(invite);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Waits for an admin to approve; the status call also refreshes our cookie when that happens.
  useEffect(() => {
    let stopped = false;
    async function check() {
      try {
        const s = await api.authStatus();
        if (stopped) return;
        setName(s.firstName ?? s.username);
        setAccess(s.access);
        setUntil(s.accessUntil);
        if (s.access === "ACTIVE") hardNavigate("/photos");
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) hardNavigate("/login?error=rejected");
      }
    }
    void check();
    const id = setInterval(check, POLL_MS);
    return () => {
      stopped = true;
      clearInterval(id);
    };
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const v = code.trim();
    if (!v || busy) return;
    setBusy(true);
    setError(null);
    try {
      await api.activate(v);
      hardNavigate("/photos");
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  async function signOut() {
    await api.logout().catch(() => {});
    hardNavigate("/login");
  }

  const who = name ? `You're signed in as ${name}` : "You're signed in";
  const view = {
    PENDING: {
      icon: Hourglass,
      title: "Waiting for verification",
      body: `${who}, but your account isn't verified yet. Enter an invite code to start using Tele-Shelf, or wait for the admin to approve you.`,
    },
    SUSPENDED: {
      icon: PauseCircle,
      title: "Access paused",
      body: `${who}, but the admin has paused your access. Your files are safe in your Telegram. Ask the admin to restore access.`,
    },
    EXPIRED: {
      icon: CalendarX,
      title: "Access ended",
      body: `${who}, but your access ended${until ? ` on ${formatDate(until)}` : ""}. Your files are safe in your Telegram. Ask the admin to extend it.`,
    },
    ACTIVE: { icon: Loader2, title: "Opening Tele-Shelf…", body: "" },
  }[access];
  const Icon = view.icon;

  return (
    <div className="w-full max-w-sm space-y-6">
      <div className="space-y-3">
        <span className="grid size-12 place-items-center rounded-2xl bg-accent text-primary">
          <Icon className="size-6" />
        </span>
        <h1 className="text-2xl font-semibold tracking-[-0.01em]">{view.title}</h1>
        <p className="text-sm text-muted-foreground">
          {view.body} This page updates on its own.
        </p>
      </div>

      {access === "PENDING" && (
        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="code">Invite code</Label>
            <Input
              id="code"
              autoComplete="off"
              spellCheck={false}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              aria-invalid={!!error || undefined}
              autoFocus
            />
          </div>
          {error && (
            <p className="text-sm text-destructive" role="alert">
              {error}
            </p>
          )}
          <Button type="submit" size="lg" className="w-full" disabled={!code.trim() || busy}>
            {busy && <Loader2 className="animate-spin" />}
            Verify
          </Button>
        </form>
      )}

      <p className="text-center text-sm text-muted-foreground">
        Wrong account?{" "}
        <button type="button" onClick={() => void signOut()} className="font-medium text-primary transition-colors hover:text-primary/80">
          Sign out
        </button>
      </p>
    </div>
  );
}
