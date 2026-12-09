"use client";

import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api, ApiError } from "@/lib/api/client";
import { getClient, saveSession, sessionString } from "@/lib/telegram/client";

type Step = "connecting" | "phone" | "code" | "password" | "invite" | "busy" | "failed";

const PROMPTS = {
  phone: {
    title: "Sign in with Telegram",
    label: "Phone number",
    hint: "The number on your Telegram account, with country code, e.g. +8801XXXXXXXXX.",
    type: "tel",
    auto: "tel",
    mode: "tel",
    action: "Send code",
  },
  code: {
    title: "Enter the login code",
    label: "Login code",
    hint: "Telegram sent it to your Telegram app, not by SMS.",
    type: "text",
    auto: "one-time-code",
    mode: "numeric",
    action: "Continue",
  },
  password: {
    title: "Two-step verification",
    label: "Telegram password",
    hint: "Your account has a cloud password. Enter it to finish signing in.",
    type: "password",
    auto: "current-password",
    mode: "text",
    action: "Sign in",
  },
  invite: {
    title: "Enter your invite code",
    label: "Invite code",
    hint: "Tele-Shelf is invite-only. Ask the person who runs it for a code.",
    type: "text",
    auto: "off",
    mode: "text",
    action: "Join",
  },
} as const;

function safeNext(next: string | null) {
  return next && next.startsWith("/") && !next.startsWith("//") ? next : "/photos";
}

export function LoginForm() {
  const params = useSearchParams();
  const next = safeNext(params.get("next"));
  const [step, setStep] = useState<Step>("connecting");
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const resolver = useRef<((v: string) => void) | null>(null);
  const started = useRef(false);

  // Turns a UI step into a promise GramJS can await.
  const ask = (s: "phone" | "code" | "password") =>
    new Promise<string>((resolve) => {
      setValue("");
      setStep(s);
      resolver.current = resolve;
    });

  async function verifyWithServer(inviteCode?: string) {
    setStep("busy");
    const client = await getClient();
    try {
      await api.verify(sessionString(client), inviteCode);
      window.location.assign(next);
    } catch (e) {
      if (e instanceof ApiError && (e.code === "invite_required" || e.code === "invite_invalid")) {
        setError(e.code === "invite_invalid" ? e.message : null);
        setValue("");
        setStep("invite");
        return;
      }
      throw e;
    }
  }

  async function login() {
    setError(null);
    setStep("connecting");
    try {
      const client = await getClient();
      if (!(await client.checkAuthorization())) {
        await client.start({
          phoneNumber: () => ask("phone"),
          phoneCode: () => ask("code"),
          password: () => ask("password"),
          onError: (e) => setError(e.message), // GramJS re-asks the same step after an error
        });
        await saveSession(client);
      }
      await verifyWithServer();
    } catch (e) {
      setError((e as Error).message);
      setStep("failed");
    }
  }

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void login();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const v = value.trim();
    if (!v) return;
    setError(null);
    if (step === "invite") {
      verifyWithServer(v).catch((err) => {
        setError((err as Error).message);
        setStep("failed");
      });
      return;
    }
    resolver.current?.(v);
    resolver.current = null;
    setStep("busy");
  }

  const prompt = step in PROMPTS ? PROMPTS[step as keyof typeof PROMPTS] : null;

  return (
    <div className="w-full max-w-sm">
      <h2 className="text-2xl font-semibold tracking-[-0.01em]">{prompt?.title ?? "Sign in with Telegram"}</h2>
      <div className="mt-6 space-y-4">
        {prompt && (
          <form onSubmit={submit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="v">{prompt.label}</Label>
              <Input
                id="v"
                type={prompt.type}
                inputMode={prompt.mode}
                autoComplete={prompt.auto}
                value={value}
                onChange={(e) => setValue(e.target.value)}
                aria-describedby="v-hint"
                aria-invalid={!!error || undefined}
                autoFocus
              />
              <p id="v-hint" className="text-sm text-muted-foreground">
                {prompt.hint}
              </p>
            </div>
            {error && (
              <p className="text-sm text-destructive" role="alert">
                {error}
              </p>
            )}
            <Button type="submit" size="lg" className="w-full" disabled={!value.trim()}>
              {prompt.action}
            </Button>
          </form>
        )}

        {(step === "connecting" || step === "busy") && (
          <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
            <Loader2 className="size-4 animate-spin" />
            {step === "connecting" ? "Connecting to Telegram…" : "Checking…"}
          </p>
        )}

        {step === "failed" && (
          <>
            {error && (
              <p className="text-sm text-destructive" role="alert">
                {error}
              </p>
            )}
            <Button variant="outline" size="lg" className="w-full" onClick={() => void login()}>
              Try again
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
