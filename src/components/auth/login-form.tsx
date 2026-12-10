"use client";

import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/api/client";
import { getClient, saveSession, sessionString } from "@/lib/telegram/client";

type Step = "connecting" | "phone" | "code" | "password" | "busy" | "failed";

const PROMPTS = {
  phone: {
    title: "Sign in with your phone number",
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
} as const;

const URL_ERRORS: Record<string, string> = {
  telegram_cancelled: "Telegram login was cancelled.",
  telegram_state: "That login link expired. Please try again.",
  telegram_failed: "Couldn't sign in with Telegram. Please try again.",
  telegram_unavailable: "Telegram login isn't set up on this server yet. Use your phone number instead.",
  rejected: "Your sign-up request was declined.",
};

function safeNext(next: string | null) {
  return next && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\") ? next : "/photos";
}

/** Telegram's paper-plane mark. */
function TelegramLogo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className={className} fill="currentColor">
      <path d="M21.94 4.3a1.2 1.2 0 0 0-1.62-1.3L2.8 9.77c-1.2.47-1.19 1.15-.22 1.45l4.5 1.4 1.73 5.3c.21.58.1.81.71.81.47 0 .68-.22.94-.47l2.25-2.19 4.68 3.46c.86.47 1.48.23 1.7-.8l3.07-14.43ZM9.04 13.3l8.8-5.55c.44-.27.84-.12.51.17l-7.53 6.8-.3 3.17-1.48-4.59Z" />
    </svg>
  );
}

export function LoginForm({ telegramLogin }: { telegramLogin: boolean }) {
  const params = useSearchParams();
  const next = safeNext(params.get("next"));
  // Signed in already, but this browser has no Telegram connection for reaching the files.
  const relogin = params.has("relogin");
  const invite = params.get("invite")?.trim() || undefined;
  const urlError = URL_ERRORS[params.get("error") ?? ""] ?? null;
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
      setStep("busy");
      // New accounts without a valid invite come back PENDING and wait for verification.
      const { user } = await api.verify(sessionString(client), invite);
      window.location.assign(user.status === "PENDING" ? "/pending" : next);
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
    resolver.current?.(v);
    resolver.current = null;
    setStep("busy");
  }

  const prompt = step in PROMPTS ? PROMPTS[step as keyof typeof PROMPTS] : null;
  const showTelegramButton = !relogin && (step === "phone" || step === "connecting" || step === "failed");
  const startUrl = `/api/auth/telegram/start?${new URLSearchParams({ next, ...(invite ? { invite } : {}) })}`;

  return (
    <div className="w-full max-w-sm">
      <h2 className="text-2xl font-semibold tracking-[-0.01em]">
        {relogin ? "Connect your Telegram" : step === "phone" || step === "connecting" ? "Sign in or sign up" : prompt?.title ?? "Sign in"}
      </h2>
      {relogin && (step === "phone" || step === "connecting") && (
        <p className="mt-2 text-sm text-muted-foreground">
          Your files live in your Telegram, so this browser needs its own connection to it. You only do this once per browser.
        </p>
      )}

      <div className="mt-6 space-y-4">
        {urlError && !relogin && (
          <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive" role="alert">
            {urlError}
          </p>
        )}

        {showTelegramButton && (
          <>
            <a
              href={startUrl}
              className="flex h-11 w-full items-center justify-center gap-2.5 rounded-lg bg-[#2AABEE] px-4 text-[0.95rem] font-medium text-white transition-colors hover:bg-[#229ED9] focus-visible:ring-3 focus-visible:ring-[#2AABEE]/40 focus-visible:outline-none"
            >
              <TelegramLogo className="size-5" />
              Continue with Telegram
            </a>
            {!telegramLogin && process.env.NODE_ENV !== "production" && (
              <p className="text-xs text-muted-foreground">
                Dev note: set TELEGRAM_CLIENT_ID and TELEGRAM_CLIENT_SECRET in .env and restart the server to enable this button.
              </p>
            )}
            <div className="flex items-center gap-3 text-xs text-muted-foreground">
              <span className="h-px flex-1 bg-border" />
              or use your phone number
              <span className="h-px flex-1 bg-border" />
            </div>
          </>
        )}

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
                autoFocus={!showTelegramButton}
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
            <Button type="submit" size="lg" variant={showTelegramButton ? "outline" : "default"} className="w-full" disabled={!value.trim()}>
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

        {!relogin && (
          <p className="pt-2 text-center text-xs text-muted-foreground">
            New here? Signing in creates your account. Tele-Shelf is invite-only, so you&rsquo;ll be asked for your invite code
            before you can use it.
          </p>
        )}
      </div>
    </div>
  );
}
