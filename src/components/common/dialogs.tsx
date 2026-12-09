"use client";

// In-app replacements for window.confirm / window.prompt.
// Usage: `if (await confirmDialog({...}))`, `const name = await nameDialog({...})`.
import { useState } from "react";
import { create } from "zustand";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

type ConfirmRequest = {
  kind: "confirm";
  title: string;
  description?: string;
  action: string;
  destructive?: boolean;
  resolve: (ok: boolean) => void;
};
type NameRequest = {
  kind: "name";
  title: string;
  label: string;
  initial?: string;
  action: string;
  resolve: (value: string | null) => void;
};
type Request = ConfirmRequest | NameRequest;

const useDialogStore = create<{ current: Request | null }>(() => ({ current: null }));

export function confirmDialog(opts: Omit<ConfirmRequest, "kind" | "resolve">): Promise<boolean> {
  return new Promise((resolve) => useDialogStore.setState({ current: { kind: "confirm", ...opts, resolve } }));
}

export function nameDialog(opts: Omit<NameRequest, "kind" | "resolve">): Promise<string | null> {
  return new Promise((resolve) => useDialogStore.setState({ current: { kind: "name", ...opts, resolve } }));
}

/** Mounted once, in the app shell. */
export function DialogHost() {
  const current = useDialogStore((s) => s.current);

  function close(result: boolean | string | null) {
    if (!current) return;
    if (current.kind === "confirm") current.resolve(result === true);
    else current.resolve(typeof result === "string" ? result : null);
    useDialogStore.setState({ current: null });
  }

  return (
    <Dialog open={!!current} onOpenChange={(open) => !open && close(null)}>
      {current && (
        <DialogContent className="sm:max-w-md">
          {current.kind === "confirm" ? (
            <>
              <DialogHeader>
                <DialogTitle>{current.title}</DialogTitle>
                {current.description && <DialogDescription>{current.description}</DialogDescription>}
              </DialogHeader>
              <DialogFooter>
                <Button variant="ghost" onClick={() => close(false)}>
                  Cancel
                </Button>
                <Button
                  variant={current.destructive ? "destructive" : "default"}
                  className={current.destructive ? "bg-destructive text-white hover:bg-destructive/90" : undefined}
                  onClick={() => close(true)}
                  autoFocus
                >
                  {current.action}
                </Button>
              </DialogFooter>
            </>
          ) : (
            <NameForm key={current.title} request={current} onDone={close} />
          )}
        </DialogContent>
      )}
    </Dialog>
  );
}

function NameForm({ request, onDone }: { request: NameRequest; onDone: (v: string | null) => void }) {
  const [value, setValue] = useState(request.initial ?? "");
  const trimmed = value.trim();
  const unchanged = trimmed === (request.initial ?? "").trim();
  return (
    <form
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (trimmed && !unchanged) onDone(trimmed);
      }}
    >
      <DialogHeader>
        <DialogTitle>{request.title}</DialogTitle>
      </DialogHeader>
      <Input
        aria-label={request.label}
        placeholder={request.label}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onFocus={(e) => {
          // Select the name without its extension, like a file manager.
          const dot = e.target.value.lastIndexOf(".");
          e.target.setSelectionRange(0, dot > 0 ? dot : e.target.value.length);
        }}
        autoFocus
        maxLength={255}
      />
      <DialogFooter>
        <Button type="button" variant="ghost" onClick={() => onDone(null)}>
          Cancel
        </Button>
        <Button type="submit" disabled={!trimmed || unchanged}>
          {request.action}
        </Button>
      </DialogFooter>
    </form>
  );
}
