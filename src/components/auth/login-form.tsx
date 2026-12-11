"use client";

import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ChevronDown, Loader2 } from "lucide-react";
import type { TelegramClient } from "telegram";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/api/client";
import { getClient, saveSession, sessionString } from "@/lib/telegram/client";
import { countries, dialCode, toInternational } from "@/lib/phone/countries";

type Step = "connecting" | "phone" | "code" | "password" | "busy" | "failed";

const PROMPTS = {
  phone: {
    title: "Sign in with your phone number",
    label: "Phone number",
    hint: "The number on your Telegram account. Telegram sends the login code to your Telegram app.",
    type: "tel",
    auto: "tel",
    mode: "tel",
    action: "Send code",
  },
  code: {
    title: "Enter the Telegram login code",
    label: "Telegram login code",
    hint: "The 5-digit code Telegram just sent to your Telegram app (not by SMS). This is not your invite code.",
    type: "text",
    auto: "one-time-code",
    mode: "numeric",
    action: "Continue",
  },
  password: {
    title: "Two-step verification",
    label: "Telegram password",
    hint: "Your account has a cloud password. It's checked by Telegram directly from this browser and is never sent to Tele-Shelf's server.",
    type: "password",
    auto: "current-password",
    mode: "text",
    action: "Sign in",
  },
} as const;

/** Telegram's raw error codes, in words. */
function friendlyError(message: string) {
  if (/PHONE_CODE_INVALID/.test(message))
    return "That login code is wrong. Use the code Telegram sent to your Telegram app, not an invite code.";
  if (/PHONE_CODE_EXPIRED/.test(message)) return "That login code expired. Reload the page to get a new one.";
  if (/PHONE_NUMBER_INVALID/.test(message)) return "Telegram doesn't recognise that number. Check the country and the number.";
  if (/PASSWORD_HASH_INVALID/.test(message)) return "Wrong Telegram password. Try again.";
  if (/FLOOD_WAIT/.test(message)) return "Too many attempts. Telegram asks you to wait a while before trying again.";
  return message;
}

const URL_ERRORS: Record<string, string> = {
  rejected: "Your sign-up request was declined.",
};

function safeNext(next: string | null) {
  return next && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\") ? next : "/photos";
}

export function LoginForm({ defaultCountry }: { defaultCountry: string }) {
  const params = useSearchParams();
  const next = safeNext(params.get("next"));
  // Signed in already, but this browser has no Telegram connection for reaching the files.
  const relogin = params.has("relogin");
  const invite = params.get("invite")?.trim() || undefined;
  const urlError = URL_ERRORS[params.get("error") ?? ""] ?? null;
  const [step, setStep] = useState<Step>("connecting");
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [country, setCountry] = useState(defaultCountry);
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
          onError: (e) => setError(friendlyError(e.message)), // GramJS re-asks the same step after an error
        });
        await saveSession(client);
      }
      await finish(client);
    } catch (e) {
      setError(friendlyError((e as Error).message));
      setStep("failed");
    }
  }

  async function finish(client: TelegramClient) {
    setStep("busy");
    // Waiting, suspended or expired accounts go to the /pending page.
    const { access } = await api.verify(sessionString(client), invite);
    window.location.assign(access === "ACTIVE" ? next : "/pending");
  }


  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void login();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    let v = value.trim();
    if (!v) return;
    if (step === "phone") {
      const full = toInternational(country, v);
      if (!full) {
        setError("That doesn't look like a phone number. Check the country and the number.");
        return;
      }
      v = full;
    }
    setError(null);
    resolver.current?.(v);
    resolver.current = null;
    setStep("busy");
  }

  const prompt = step in PROMPTS ? PROMPTS[step as keyof typeof PROMPTS] : null;
  const dial = dialCode(country);
  const phonePreview = step === "phone" && value.trim() ? toInternational(country, value) : null;

  return (
    <div className="w-full max-w-sm">
      <h2 className="text-2xl font-semibold tracking-[-0.01em]">
        {relogin
          ? "Connect your Telegram"
          : step === "phone" || step === "connecting"
            ? "Sign in with Telegram"
            : (prompt?.title ?? "Sign in")}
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


        {invite && !relogin && step !== "failed" && (
          <p className="rounded-lg bg-accent px-3 py-2 text-sm text-accent-foreground">
            You&rsquo;re invited. Your invite is applied automatically when you sign in, so you don&rsquo;t need to type it
            anywhere.
          </p>
        )}

        {prompt && (
          <form onSubmit={submit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="v">{prompt.label}</Label>
              <div className="flex gap-2">
                {step === "phone" && (
                  // Native select for the list (accessible, searchable by typing), shown as a compact "+880".
                  <div className="relative shrink-0">
                    <span
                      aria-hidden
                      className="flex h-full min-h-9 items-center gap-1 rounded-lg border border-input px-3 text-sm font-medium tabular-nums"
                    >
                      {country} +{dial}
                      <ChevronDown className="size-3.5 text-muted-foreground" />
                    </span>
                    <select
                      aria-label="Country"
                      value={country}
                      onChange={(e) => setCountry(e.target.value)}
                      className="absolute inset-0 cursor-pointer opacity-0"
                    >
                      {countries().map((c) => (
                        <option key={c.code} value={c.code}>
                          {c.name} (+{c.dial})
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                <Input
                  id="v"
                  type={prompt.type}
                  inputMode={prompt.mode}
                  autoComplete={step === "phone" ? "tel-national" : prompt.auto}
                  placeholder={step === "phone" ? "Phone number" : undefined}
                  value={value}
                  onChange={(e) => setValue(e.target.value)}
                  aria-describedby="v-hint"
                  aria-invalid={!!error || undefined}
                  autoFocus
                />
              </div>
              <p id="v-hint" className="text-sm text-muted-foreground">
                {step === "phone" && phonePreview ? (
                  <>
                    Code goes to <span className="font-medium text-foreground tabular-nums">{phonePreview}</span>
                  </>
                ) : step === "code" ? (
                  <>
                    {prompt.hint} Only enter it on a page you opened yourself at{" "}
                    <span className="font-medium text-foreground">{window.location.host}</span>, never in a chat or for someone
                    who asks for it.
                  </>
                ) : (
                  prompt.hint
                )}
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

        {!relogin && !invite && (
          <p className="pt-2 text-center text-xs text-muted-foreground">
            New here? Signing in creates your account. Tele-Shelf is invite-only, so you&rsquo;ll be asked for your invite code
            before you can use it.
          </p>
        )}
      </div>
    </div>
  );
}
