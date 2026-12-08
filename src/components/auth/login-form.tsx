"use client";

import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { api, ApiError } from "@/lib/api/client";
import { getClient, saveSession, sessionString } from "@/lib/telegram/client";

type Step = "connecting" | "phone" | "code" | "password" | "invite" | "busy" | "failed";

const PROMPTS = {
  phone: { label: "Phone number", hint: "With country code, e.g. +8801XXXXXXXXX", type: "tel", auto: "tel" },
  code: { label: "Login code", hint: "Telegram sent a code to your Telegram app.", type: "text", auto: "one-time-code" },
  password: { label: "Two-step verification password", hint: "Your Telegram cloud password.", type: "password", auto: "current-password" },
  invite: { label: "Invite code", hint: "Tele-Shelf is invite-only. Ask the owner for a code.", type: "text", auto: "off" },
} as const;

function safeNext(next: string | null) {
  return next && next.startsWith("/") && !next.startsWith("//") ? next : "/files";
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
    <Card className="w-full max-w-sm">
      <CardHeader>
        <CardTitle className="text-xl">Tele-Shelf</CardTitle>
        <CardDescription>Sign in with your Telegram account. Your files stay in your own Telegram.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {prompt && (
          <form onSubmit={submit} className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="v">{prompt.label}</Label>
              <Input
                id="v"
                type={prompt.type}
                autoComplete={prompt.auto}
                value={value}
                onChange={(e) => setValue(e.target.value)}
                autoFocus
              />
              <p className="text-xs text-muted-foreground">{prompt.hint}</p>
            </div>
            <Button type="submit" className="w-full">
              Continue
            </Button>
          </form>
        )}

        {(step === "connecting" || step === "busy") && (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" />
            {step === "connecting" ? "Connecting to Telegram…" : "Please wait…"}
          </div>
        )}

        {error && <p className="text-sm text-destructive">{error}</p>}

        {step === "failed" && (
          <Button variant="outline" className="w-full" onClick={() => void login()}>
            Try again
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
