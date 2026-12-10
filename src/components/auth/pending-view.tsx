"use client";

import { useEffect, useState } from "react";
import { Hourglass, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api, ApiError } from "@/lib/api/client";

const POLL_MS = 15_000;

/** Full page load on purpose: the session cookie just changed and the proxy must see it. */
function hardNavigate(path: string) {
  window.location.assign(path);
}

/** Shown to a user who signed in with Telegram but has no verified invite yet. */
export function PendingView() {
  const [name, setName] = useState<string | null>(null);
  const [code, setCode] = useState("");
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
        if (s.status === "ACTIVE") hardNavigate("/photos");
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

  return (
    <div className="w-full max-w-sm space-y-6">
      <div className="space-y-3">
        <span className="grid size-12 place-items-center rounded-2xl bg-accent text-primary">
          <Hourglass className="size-6" />
        </span>
        <h1 className="text-2xl font-semibold tracking-[-0.01em]">Waiting for verification</h1>
        <p className="text-sm text-muted-foreground">
          {name ? `You're signed in as ${name}, ` : "You're signed in, "}
          but your account isn&rsquo;t verified yet. Enter an invite code to start using Tele-Shelf, or wait for the
          admin to approve you. This page updates on its own.
        </p>
      </div>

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

      <p className="text-center text-sm text-muted-foreground">
        Wrong account?{" "}
        <button type="button" onClick={() => void signOut()} className="font-medium text-primary transition-colors hover:text-primary/80">
          Sign out
        </button>
      </p>
    </div>
  );
}
