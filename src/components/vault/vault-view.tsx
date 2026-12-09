"use client";

import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Copy, Download, KeyRound, Loader2, Lock, LockKeyhole } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { FileBrowser } from "@/components/files/file-browser";
import { WrongSecretError } from "@/lib/crypto/vault-keys";
import { useVault } from "@/stores/vault";

const MIN_PASSPHRASE = 10;

export function VaultView() {
  const status = useVault((s) => s.status);
  const load = useVault((s) => s.load);
  const lock = useVault((s) => s.lock);
  const queryClient = useQueryClient();
  const [loadError, setLoadError] = useState<string | null>(null);
  const [recoveryKey, setRecoveryKey] = useState<string | null>(null); // shown once after setup
  const [changing, setChanging] = useState(false);

  useEffect(() => {
    if (status === "unknown") load().catch((e) => setLoadError((e as Error).message));
  }, [status, load]);

  // Decrypted names must not outlive the unlock.
  useEffect(() => {
    if (status !== "unlocked") {
      queryClient.removeQueries({ queryKey: ["folder", "vault"] });
      queryClient.removeQueries({ queryKey: ["folders-all", "vault"] });
    }
  }, [status, queryClient]);

  if (loadError) return <Centered><p className="text-sm text-destructive">{loadError}</p></Centered>;
  if (status === "unknown") {
    return (
      <Centered>
        <Loader2 className="size-5 animate-spin text-muted-foreground" />
      </Centered>
    );
  }
  if (recoveryKey) return <RecoveryKeyScreen recoveryKey={recoveryKey} onDone={() => setRecoveryKey(null)} />;
  if (status === "none") return <SetupScreen onCreated={setRecoveryKey} />;
  if (status === "locked") return <UnlockScreen />;

  if (changing) return <ChangePassphrase onDone={() => setChanging(false)} />;
  return (
    <FileBrowser
      space="vault"
      extraActions={
        <>
          <Button size="icon" variant="ghost" onClick={() => setChanging(true)} aria-label="Change passphrase" title="Change passphrase">
            <KeyRound />
          </Button>
          <Button variant="outline" onClick={lock} title="Lock now">
            <Lock /> <span className="hidden sm:inline">Lock</span>
          </Button>
        </>
      }
    />
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  return <div className="flex min-h-[70vh] items-center justify-center p-4">{children}</div>;
}

function useAsync() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function run(fn: () => Promise<void>, wrongSecretMessage = "That's not right. Try again.") {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof WrongSecretError ? wrongSecretMessage : (e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, setError, run };
}

function SetupScreen({ onCreated }: { onCreated: (recoveryKey: string) => void }) {
  const setup = useVault((s) => s.setup);
  const [pass, setPass] = useState("");
  const [confirm, setConfirm] = useState("");
  const { busy, error, setError, run } = useAsync();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (pass.length < MIN_PASSPHRASE) return setError(`Use at least ${MIN_PASSPHRASE} characters.`);
    if (pass !== confirm) return setError("The passphrases don't match.");
    void run(async () => onCreated(await setup(pass)));
  }

  return (
    <Centered>
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <LockKeyhole className="size-5" /> Set up your Locked Folder
          </CardTitle>
          <CardDescription>
            Locked Folder files are encrypted in your browser before upload. Nobody else can read them: not Telegram, not the
            Tele-Shelf server, not the admin. If you lose both your passphrase and your recovery key, the files are gone for
            good.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={submit} className="space-y-3">
            <Field id="pass" label="Passphrase" value={pass} onChange={setPass} autoComplete="new-password" autoFocus />
            <Field id="confirm" label="Confirm passphrase" value={confirm} onChange={setConfirm} autoComplete="new-password" />
            <p className="text-xs text-muted-foreground">
              At least {MIN_PASSPHRASE} characters. A few random words work well. Don&apos;t reuse your Telegram password.
            </p>
            {error && <p className="text-sm text-destructive">{error}</p>}
            <Button type="submit" className="w-full" disabled={busy}>
              {busy ? <><Loader2 className="animate-spin" /> Creating…</> : "Create Locked Folder"}
            </Button>
          </form>
        </CardContent>
      </Card>
    </Centered>
  );
}

function RecoveryKeyScreen({ recoveryKey, onDone }: { recoveryKey: string; onDone: () => void }) {
  const [saved, setSaved] = useState(false);
  const [copied, setCopied] = useState(false);

  function downloadKey() {
    const text = `Tele-Shelf Locked Folder recovery key\n\n${recoveryKey}\n\nKeep this somewhere safe and offline. It can reset your Locked Folder passphrase.\n`;
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: "tele-shelf-recovery-key.txt" });
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <Centered>
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>Save your recovery key</CardTitle>
          <CardDescription>
            If you forget your passphrase, this key is the only way back into your Locked Folder. It is shown once. Write it down or
            store it in a password manager.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <code className="block rounded-lg bg-muted p-3 text-center font-mono text-sm leading-relaxed break-all select-all">
            {recoveryKey}
          </code>
          <div className="flex gap-2">
            <Button
              variant="outline"
              className="flex-1"
              onClick={() => navigator.clipboard.writeText(recoveryKey).then(() => setCopied(true))}
            >
              <Copy /> {copied ? "Copied" : "Copy"}
            </Button>
            <Button variant="outline" className="flex-1" onClick={downloadKey}>
              <Download /> Download
            </Button>
          </div>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-0.5" checked={saved} onChange={(e) => setSaved(e.target.checked)} />
            I saved my recovery key somewhere safe.
          </label>
          <Button className="w-full" disabled={!saved} onClick={onDone}>
            Open Locked Folder
          </Button>
        </CardContent>
      </Card>
    </Centered>
  );
}

function UnlockScreen() {
  const unlock = useVault((s) => s.unlock);
  const reset = useVault((s) => s.reset);
  const [mode, setMode] = useState<"unlock" | "recover">("unlock");
  const [pass, setPass] = useState("");
  const [recovery, setRecovery] = useState("");
  const [newPass, setNewPass] = useState("");
  const { busy, error, setError, run } = useAsync();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (mode === "unlock") return void run(() => unlock(pass), "Wrong passphrase.");
    if (newPass.length < MIN_PASSPHRASE) return setError(`Use at least ${MIN_PASSPHRASE} characters.`);
    void run(() => reset({ recoveryKey: recovery }, newPass), "That recovery key doesn't match this Locked Folder.");
  }

  return (
    <Centered>
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <LockKeyhole className="size-5" /> {mode === "unlock" ? "Locked Folder is locked" : "Reset passphrase"}
          </CardTitle>
          <CardDescription>
            {mode === "unlock"
              ? "Enter your Locked Folder passphrase. It locks again after 10 minutes of inactivity."
              : "Enter your recovery key and choose a new passphrase."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={submit} className="space-y-3">
            {mode === "unlock" ? (
              <Field id="pass" label="Passphrase" value={pass} onChange={setPass} autoComplete="current-password" autoFocus />
            ) : (
              <>
                <div className="space-y-1.5">
                  <Label htmlFor="recovery">Recovery key</Label>
                  <Input
                    id="recovery"
                    value={recovery}
                    onChange={(e) => setRecovery(e.target.value)}
                    className="font-mono"
                    autoComplete="off"
                    spellCheck={false}
                    autoFocus
                  />
                </div>
                <Field id="new" label="New passphrase" value={newPass} onChange={setNewPass} autoComplete="new-password" />
              </>
            )}
            {error && <p className="text-sm text-destructive">{error}</p>}
            <Button type="submit" className="w-full" disabled={busy}>
              {busy ? <><Loader2 className="animate-spin" /> Checking…</> : mode === "unlock" ? "Unlock" : "Reset and unlock"}
            </Button>
            <button
              type="button"
              className="w-full text-center text-xs text-muted-foreground hover:text-foreground"
              onClick={() => {
                setMode(mode === "unlock" ? "recover" : "unlock");
                setError(null);
              }}
            >
              {mode === "unlock" ? "Forgot passphrase? Use your recovery key" : "Back to unlock"}
            </button>
          </form>
        </CardContent>
      </Card>
    </Centered>
  );
}

function ChangePassphrase({ onDone }: { onDone: () => void }) {
  const reset = useVault((s) => s.reset);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const { busy, error, setError, run } = useAsync();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (next.length < MIN_PASSPHRASE) return setError(`Use at least ${MIN_PASSPHRASE} characters.`);
    if (next !== confirm) return setError("The new passphrases don't match.");
    void run(async () => {
      await reset({ passphrase: current }, next);
      onDone();
    }, "Current passphrase is wrong.");
  }

  return (
    <div className="flex justify-center p-4 md:p-8">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle>Change passphrase</CardTitle>
          <CardDescription>Your files don&apos;t need re-encrypting, and your recovery key stays the same.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={submit} className="space-y-3">
            <Field id="cur" label="Current passphrase" value={current} onChange={setCurrent} autoComplete="current-password" autoFocus />
            <Field id="next" label="New passphrase" value={next} onChange={setNext} autoComplete="new-password" />
            <Field id="conf" label="Confirm new passphrase" value={confirm} onChange={setConfirm} autoComplete="new-password" />
            {error && <p className="text-sm text-destructive">{error}</p>}
            <div className="flex gap-2">
              <Button type="button" variant="ghost" className="flex-1" onClick={onDone}>
                Cancel
              </Button>
              <Button type="submit" className="flex-1" disabled={busy}>
                {busy ? <Loader2 className="animate-spin" /> : "Change"}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

function Field(props: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  autoComplete: string;
  autoFocus?: boolean;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={props.id}>{props.label}</Label>
      <Input
        id={props.id}
        type="password"
        value={props.value}
        onChange={(e) => props.onChange(e.target.value)}
        autoComplete={props.autoComplete}
        autoFocus={props.autoFocus}
      />
    </div>
  );
}
