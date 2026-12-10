"use client";

import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export const DAY = 86_400_000;

/** Local date (yyyy-mm-dd) for an <input type="date">. */
export function toDateInput(d: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** End of the chosen local day, as ISO. */
export function endOfDay(dateInput: string) {
  return new Date(`${dateInput}T23:59:59`).toISOString();
}

export type DateRequest = {
  key: string;
  title: string;
  description?: ReactNode;
  label: string;
  /** Current date (ISO), if any; a past or missing one starts at tomorrow. */
  initial?: string | null;
};

/** Pick a future date; the result is the end of that day. */
export function DateDialog({
  request,
  onClose,
  onSave,
}: {
  request: DateRequest | null;
  onClose: () => void;
  onSave: (iso: string) => void;
}) {
  return (
    <Dialog open={!!request} onOpenChange={(open) => !open && onClose()}>
      {request && (
        <DialogContent className="sm:max-w-sm">
          <DateForm key={request.key} request={request} onClose={onClose} onSave={onSave} />
        </DialogContent>
      )}
    </Dialog>
  );
}

function DateForm({ request, onClose, onSave }: { request: DateRequest; onClose: () => void; onSave: (iso: string) => void }) {
  const [today] = useState(() => toDateInput(new Date()));
  const [value, setValue] = useState(() =>
    request.initial && new Date(request.initial) > new Date()
      ? toDateInput(new Date(request.initial))
      : toDateInput(new Date(Date.now() + DAY)),
  );
  return (
    <form
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (value) onSave(endOfDay(value));
      }}
    >
      <DialogHeader>
        <DialogTitle>{request.title}</DialogTitle>
        {request.description && <DialogDescription>{request.description}</DialogDescription>}
      </DialogHeader>
      <div className="space-y-2">
        <Label htmlFor="date-dialog-input">{request.label}</Label>
        <Input id="date-dialog-input" type="date" min={today} value={value} onChange={(e) => setValue(e.target.value)} autoFocus />
      </div>
      <DialogFooter>
        <Button type="button" variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={!value}>
          Save
        </Button>
      </DialogFooter>
    </form>
  );
}
