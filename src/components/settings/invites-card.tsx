"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarClock, Copy, Infinity as InfinityIcon, Link2, MoreVertical, Pencil, Plus, RefreshCw, TimerOff, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { api } from "@/lib/api/client";
import { formatDate } from "@/lib/format";
import { confirmDialog, nameDialog } from "@/components/common/dialogs";
import type { InviteDTO } from "@/types";

const DAY = 86_400_000;
// Value is days from now; 0 = never, -1 = a custom date.
const EXPIRY_CHOICES = [
  { label: "Never", days: 0 },
  { label: "In 1 day", days: 1 },
  { label: "In 7 days", days: 7 },
  { label: "In 30 days", days: 30 },
  { label: "Custom date…", days: -1 },
] as const;

/** End of the chosen local day, as ISO. */
function endOfDay(dateInput: string) {
  return new Date(`${dateInput}T23:59:59`).toISOString();
}

const SELECT =
  "h-9 rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

function inviteLink(code: string) {
  return `${window.location.origin}/login?invite=${encodeURIComponent(code)}`;
}

/** Local date (yyyy-mm-dd) for an <input type="date">. */
function toDateInput(d: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function copy(text: string, what: string) {
  navigator.clipboard.writeText(text).then(
    () => toast.success(`${what} copied`),
    () => toast.error("Couldn't copy to the clipboard"),
  );
}

export function InvitesCard() {
  const queryClient = useQueryClient();
  const { data } = useQuery({ queryKey: ["invites"], queryFn: api.invites });
  const [note, setNote] = useState("");
  const [days, setDays] = useState(0);
  const [customDate, setCustomDate] = useState("");
  const [today] = useState(() => toDateInput(new Date()));
  const [creating, setCreating] = useState(false);
  const [dateFor, setDateFor] = useState<InviteDTO | null>(null);

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["invites"] });

  async function create(e: React.FormEvent) {
    e.preventDefault();
    if (days === -1 && !customDate) {
      toast.error("Pick an expiry date");
      return;
    }
    const expiresAt =
      days === -1 ? endOfDay(customDate) : days > 0 ? new Date(Date.now() + days * DAY).toISOString() : null;
    setCreating(true);
    try {
      const { invite } = await api.createInvite(note.trim() || undefined, expiresAt);
      setNote("");
      setDays(0);
      setCustomDate("");
      await refresh();
      copy(inviteLink(invite.code), "Invite link");
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setCreating(false);
    }
  }

  async function update(inv: InviteDTO, data: Parameters<typeof api.updateInvite>[1], done: string) {
    try {
      await api.updateInvite(inv.id, data);
      await refresh();
      toast.success(done);
    } catch (err) {
      toast.error((err as Error).message);
    }
  }

  async function editNote(inv: InviteDTO) {
    const value = await nameDialog({ title: "Edit note", label: "Who is it for?", initial: inv.note ?? "", action: "Save" });
    if (value !== null) await update(inv, { note: value }, "Note saved");
  }

  async function remove(inv: InviteDTO) {
    const ok = await confirmDialog({
      title: "Delete this invite?",
      description: inv.usedBy
        ? "This only removes it from the list. The person who joined with it keeps their account."
        : "The code stops working right away. Anyone you sent it to won't be able to sign up with it.",
      action: "Delete",
      destructive: true,
    });
    if (!ok) return;
    try {
      await api.deleteInvite(inv.id);
      await refresh();
      toast.success("Invite deleted");
    } catch (err) {
      toast.error((err as Error).message);
    }
  }

  async function regenerate(inv: InviteDTO) {
    const ok = await confirmDialog({
      title: "Issue a new code?",
      description: "The current code stops working. Send the new one to your friend.",
      action: "New code",
    });
    if (ok) await update(inv, { regenerate: true }, "New code issued");
  }

  const expireIn = (inv: InviteDTO, d: number) =>
    update(inv, { expiresAt: new Date(Date.now() + d * DAY).toISOString() }, `Now valid for ${d} day${d === 1 ? "" : "s"}`);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Invite friends</CardTitle>
        <CardDescription>
          Single-use codes. Send the link and your friend is verified as soon as they sign in with Telegram, or send the code for them to enter on the waiting screen.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <form onSubmit={create} className="flex flex-wrap gap-2">
          <Input className="min-w-40 flex-1" placeholder="Who is it for? (optional)" value={note} onChange={(e) => setNote(e.target.value)} maxLength={100} />
          <label className="flex items-center gap-2 text-sm text-muted-foreground">
            Expires
            <select className={SELECT} value={days} onChange={(e) => setDays(Number(e.target.value))}>
              {EXPIRY_CHOICES.map((c) => (
                <option key={c.days} value={c.days}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>
          {days === -1 && (
            <Input
              type="date"
              aria-label="Expiry date"
              className="w-auto"
              min={today}
              value={customDate}
              onChange={(e) => setCustomDate(e.target.value)}
              required
            />
          )}
          <Button type="submit" disabled={creating}>
            <Plus /> Create
          </Button>
        </form>

        <ul className="divide-y rounded-xl border text-sm">
          {data?.invites.length === 0 && <li className="p-3 text-muted-foreground">No invites yet.</li>}
          {data?.invites.map((inv) => {
            const expired = !!inv.expiresAt && new Date(inv.expiresAt) < new Date();
            const active = !inv.usedBy && !expired;
            const status = inv.usedBy
              ? `Used by ${inv.usedBy.firstName ?? inv.usedBy.username ?? "someone"}`
              : expired
                ? "Expired"
                : inv.expiresAt
                  ? `Until ${formatDate(inv.expiresAt)}`
                  : "Never expires";
            return (
              <li key={inv.id} className="flex items-center gap-2 p-3">
                <code className={`font-mono ${active ? "" : "text-muted-foreground line-through decoration-muted-foreground/50"}`}>{inv.code}</code>
                <span className="min-w-0 flex-1 truncate text-muted-foreground">{inv.note}</span>
                <span className={`text-xs ${expired && !inv.usedBy ? "text-destructive" : "text-muted-foreground"}`}>{status}</span>
                {active && (
                  <Button size="icon-sm" variant="ghost" aria-label="Copy invite link" title="Copy invite link" onClick={() => copy(inviteLink(inv.code), "Invite link")}>
                    <Link2 />
                  </Button>
                )}
                <DropdownMenu>
                  <DropdownMenuTrigger render={<Button size="icon-sm" variant="ghost" aria-label={`Actions for invite ${inv.code}`} />}>
                    <MoreVertical />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="min-w-48">
                    {active && (
                      <DropdownMenuItem onClick={() => copy(inv.code, "Invite code")}>
                        <Copy /> Copy code
                      </DropdownMenuItem>
                    )}
                    <DropdownMenuItem onClick={() => void editNote(inv)}>
                      <Pencil /> Edit note
                    </DropdownMenuItem>
                    {!inv.usedBy && (
                      <>
                        <DropdownMenuItem onClick={() => void regenerate(inv)}>
                          <RefreshCw /> New code
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuGroup>
                          <DropdownMenuLabel>Expiry</DropdownMenuLabel>
                          <DropdownMenuItem onClick={() => void expireIn(inv, 7)}>
                            <CalendarClock /> 7 days from now
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={() => void expireIn(inv, 30)}>
                            <CalendarClock /> 30 days from now
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={() => setDateFor(inv)}>
                            <CalendarClock /> Pick a date…
                          </DropdownMenuItem>
                          {inv.expiresAt && (
                            <DropdownMenuItem onClick={() => void update(inv, { expiresAt: null }, "Invite never expires")}>
                              <InfinityIcon /> Never expires
                            </DropdownMenuItem>
                          )}
                          {!expired && (
                            <DropdownMenuItem onClick={() => void update(inv, { expiresAt: new Date().toISOString() }, "Invite expired")}>
                              <TimerOff /> Expire now
                            </DropdownMenuItem>
                          )}
                        </DropdownMenuGroup>
                      </>
                    )}
                    <DropdownMenuSeparator />
                    <DropdownMenuItem variant="destructive" onClick={() => void remove(inv)}>
                      <Trash2 /> Delete invite
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </li>
            );
          })}
        </ul>
      </CardContent>

      <ExpiryDateDialog
        invite={dateFor}
        onClose={() => setDateFor(null)}
        onSave={async (inv, date) => {
          setDateFor(null);
          await update(inv, { expiresAt: date.toISOString() }, `Valid until ${formatDate(date.toISOString())}`);
        }}
      />
    </Card>
  );
}

function ExpiryDateDialog({
  invite,
  onClose,
  onSave,
}: {
  invite: InviteDTO | null;
  onClose: () => void;
  onSave: (inv: InviteDTO, date: Date) => void;
}) {
  return (
    <Dialog open={!!invite} onOpenChange={(open) => !open && onClose()}>
      {invite && (
        <DialogContent className="sm:max-w-sm">
          <ExpiryDateForm key={invite.id} invite={invite} onClose={onClose} onSave={onSave} />
        </DialogContent>
      )}
    </Dialog>
  );
}

function ExpiryDateForm({ invite, onClose, onSave }: { invite: InviteDTO; onClose: () => void; onSave: (inv: InviteDTO, date: Date) => void }) {
  const [today] = useState(() => toDateInput(new Date()));
  const [value, setValue] = useState(() =>
    invite.expiresAt && new Date(invite.expiresAt) > new Date()
      ? toDateInput(new Date(invite.expiresAt))
      : toDateInput(new Date(Date.now() + DAY)),
  );
  return (
    <form
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!value) return;
        // Valid through the end of the chosen day, local time.
        onSave(invite, new Date(endOfDay(value)));
      }}
    >
      <DialogHeader>
        <DialogTitle>Change expiry date</DialogTitle>
        <DialogDescription>
          Invite <code className="font-mono">{invite.code}</code> works until the end of this day.
        </DialogDescription>
      </DialogHeader>
      <div className="space-y-2">
        <Label htmlFor="invite-expiry">Expires on</Label>
        <Input id="invite-expiry" type="date" min={today} value={value} onChange={(e) => setValue(e.target.value)} autoFocus />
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
