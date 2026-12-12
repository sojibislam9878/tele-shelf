"use client";

import Link from "next/link";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarClock, Check, Infinity as InfinityIcon, Loader2, MoreVertical, PauseCircle, PlayCircle, ShieldCheck, ShieldOff, Trash2, Search, UserPlus, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
import { formatAgo, formatBytes, formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { confirmDialog } from "@/components/common/dialogs";
import { DateDialog, DAY, endOfDay, toDateInput } from "@/components/common/date-dialog";
import { resolveTelegramUser, type ResolvedUser } from "@/lib/telegram/resolve-user";
import type { Access, AdminUserDTO } from "@/types";

const label = (u: AdminUserDTO) => u.firstName ?? (u.username ? `@${u.username}` : `Telegram user ${u.telegramId}`);

const BADGE: Record<Access, { text: string; className: string }> = {
  PENDING: { text: "Waiting", className: "bg-amber-500/15 text-amber-600 dark:text-amber-400" },
  ACTIVE: { text: "Active", className: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400" },
  SUSPENDED: { text: "Paused", className: "bg-muted text-muted-foreground" },
  EXPIRED: { text: "Expired", className: "bg-destructive/10 text-destructive" },
};

const FILTERS: { key: "ALL" | Access; text: string }[] = [
  { key: "ALL", text: "All" },
  { key: "PENDING", text: "Waiting" },
  { key: "ACTIVE", text: "Active" },
  { key: "SUSPENDED", text: "Paused" },
  { key: "EXPIRED", text: "Expired" },
];

type Patch = Parameters<typeof api.updateUser>[1];
type Sort = "newest" | "active" | "storage" | "name";

/** Admin: everyone with an account. Approve, pause, limit access by date, change role, delete. */
export function UsersCard() {
  const queryClient = useQueryClient();
  const { data } = useQuery({ queryKey: ["admin-users"], queryFn: api.users, refetchInterval: 60_000 });
  const [filter, setFilter] = useState<"ALL" | Access>("ALL");
  const [dateFor, setDateFor] = useState<AdminUserDTO | null>(null);
  const [adding, setAdding] = useState(false);
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<Sort>("newest");
  const users = data?.users ?? [];
  const owner = data?.viewerIsOwner ?? false;
  const needle = q.trim().toLowerCase().replace(/^@/, "");
  const shown = users
    .filter((u) => filter === "ALL" || u.access === filter)
    .filter(
      (u) =>
        !needle ||
        [u.firstName, u.username, u.telegramId, u.invite?.note].some((v) => v?.toLowerCase().includes(needle)),
    )
    .sort((a, b) =>
      sort === "active"
        ? (b.lastActiveAt ?? "").localeCompare(a.lastActiveAt ?? "")
        : sort === "storage"
        ? Number(b.bytes) - Number(a.bytes)
        : sort === "name"
          ? label(a).localeCompare(label(b))
          : // Newest first, but anyone waiting stays on top.
            Number(b.access === "PENDING") - Number(a.access === "PENDING") || b.createdAt.localeCompare(a.createdAt),
    );
  const count = (k: "ALL" | Access) => (k === "ALL" ? users.length : users.filter((u) => u.access === k).length);

  async function run(action: () => Promise<unknown>, done: string) {
    try {
      await action();
      await queryClient.invalidateQueries({ queryKey: ["admin-users"] });
      toast.success(done);
    } catch (err) {
      toast.error((err as Error).message);
    }
  }

  const update = (u: AdminUserDTO, patch: Patch, done: string) => run(() => api.updateUser(u.id, patch), done);

  function accessFor(u: AdminUserDTO, days: number) {
    const iso = new Date(Date.now() + days * DAY).toISOString();
    // Giving an expired person a new end date also lets them back in.
    return update(u, { accessUntil: iso }, `${label(u)} has access until ${formatDate(iso)}`);
  }

  async function pause(u: AdminUserDTO) {
    const ok = await confirmDialog({
      title: `Pause ${label(u)}'s access?`,
      description: "They're moved to a “access paused” page right away (within about 30 seconds) and can't use Tele-Shelf until you restore it. Their files stay safe in their Telegram.",
      action: "Pause access",
      destructive: true,
    });
    if (ok) await update(u, { status: "SUSPENDED" }, `${label(u)}'s access is paused`);
  }

  async function remove(u: AdminUserDTO) {
    const pending = u.access === "PENDING";
    const ok = await confirmDialog({
      title: pending ? `Decline ${label(u)}?` : `Delete ${label(u)}'s account?`,
      description: pending
        ? "Their waiting account is removed and they're signed out. They could sign in again later and wait for approval."
        : `This removes their Tele-Shelf account and its file list${u.fileCount ? ` (${u.fileCount} files)` : ""}, albums and folders. The files themselves stay in their own Telegram channel. If they sign in again, they start over as a new, waiting account.`,
      action: pending ? "Decline" : "Delete account",
      destructive: true,
    });
    if (ok) await run(() => api.deleteUser(u.id), pending ? "Request declined" : "Account deleted");
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>People{count("PENDING") > 0 && ` · ${count("PENDING")} waiting`}</CardTitle>
        <CardDescription>
          Everyone with a Tele-Shelf account. Approve new people, pause access, set an end date, or change roles. Changes take
          effect within about 30 seconds.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-48 flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              type="search"
              aria-label="Search people"
              placeholder="Search name, @username, ID or invite"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              className="pl-9"
            />
          </div>
          <select aria-label="Sort people" className={cn(SELECT, "w-auto")} value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
            <option value="newest">Newest first</option>
            <option value="active">Recently active</option>
            <option value="storage">Most storage</option>
            <option value="name">Name A–Z</option>
          </select>
          <Button onClick={() => setAdding(true)}>
            <UserPlus /> Add person
          </Button>
        </div>
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filter people">
          {FILTERS.map((f) => (
            <button
              key={f.key}
              type="button"
              role="tab"
              aria-selected={filter === f.key}
              onClick={() => setFilter(f.key)}
              className={cn(
                "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                filter === f.key ? "border-primary bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {f.text} <span className="tabular-nums opacity-70">{count(f.key)}</span>
            </button>
          ))}
        </div>

        <ul className="divide-y rounded-xl border text-sm">
          {shown.length === 0 && <li className="p-3 text-muted-foreground">No one here.</li>}
          {shown.map((u) => {
            // Nobody changes themselves or an owner; only owners change other admins.
            const locked = u.isMe || u.isOwner || (u.role === "ADMIN" && !owner);
            const details = [
              u.username && u.firstName ? `@${u.username}` : null,
              u.lastActiveAt ? `active ${formatAgo(u.lastActiveAt)}` : `joined ${formatDate(u.createdAt)}`,
              u.fileCount ? `${u.fileCount} files · ${formatBytes(u.bytes)}` : null,
              u.invite ? `invite ${u.invite.note ? `"${u.invite.note}"` : u.invite.code}` : null,
            ].filter(Boolean);
            return (
              <li key={u.id} className="flex items-center gap-2 p-3">
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-1.5 font-medium">
                    <Link
                      href={`/admin/people/detail?id=${encodeURIComponent(u.id)}`}
                      className="truncate transition-colors hover:text-primary"
                      title={`See everything about ${label(u)}`}
                    >
                      {label(u)}
                    </Link>
                    {u.isMe && <span className="text-xs font-normal text-muted-foreground">(you)</span>}
                    {u.isOwner ? (
                      <span className="rounded-full bg-primary px-2 py-0.5 text-[0.7rem] font-medium text-primary-foreground">Owner</span>
                    ) : (
                      u.role === "ADMIN" && (
                        <span className="rounded-full bg-primary/15 px-2 py-0.5 text-[0.7rem] font-medium text-primary">Admin</span>
                      )
                    )}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">{details.join(" · ")}</p>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-0.5">
                  <span className={cn("rounded-full px-2 py-0.5 text-[0.7rem] font-medium", BADGE[u.access].className)}>
                    {BADGE[u.access].text}
                  </span>
                  {u.accessUntil && u.access !== "PENDING" && (
                    <span className="text-[0.7rem] text-muted-foreground">
                      {u.access === "EXPIRED" ? "ended" : "until"} {formatDate(u.accessUntil)}
                    </span>
                  )}
                </div>

                {u.access === "PENDING" && !locked && (
                  <Button size="sm" onClick={() => void update(u, { status: "ACTIVE" }, `${label(u)} approved`)}>
                    <Check /> Approve
                  </Button>
                )}

                {locked ? (
                  <span
                    className="w-8"
                    title={
                      u.isMe
                        ? "You can't change your own access"
                        : u.isOwner
                          ? "Owners are set in ADMIN_TELEGRAM_IDS"
                          : "Only an owner can change another admin"
                    }
                  />
                ) : (
                  <DropdownMenu>
                    <DropdownMenuTrigger render={<Button size="icon-sm" variant="ghost" aria-label={`Actions for ${label(u)}`} />}>
                      <MoreVertical />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="min-w-52">
                      {u.access === "PENDING" ? (
                        <DropdownMenuItem onClick={() => void update(u, { status: "ACTIVE" }, `${label(u)} approved`)}>
                          <Check /> Approve
                        </DropdownMenuItem>
                      ) : u.status === "SUSPENDED" ? (
                        <DropdownMenuItem onClick={() => void update(u, { status: "ACTIVE" }, `${label(u)}'s access is restored`)}>
                          <PlayCircle /> Restore access
                        </DropdownMenuItem>
                      ) : (
                        <DropdownMenuItem onClick={() => void pause(u)}>
                          <PauseCircle /> Pause access
                        </DropdownMenuItem>
                      )}

                      <DropdownMenuSeparator />
                      <DropdownMenuGroup>
                        <DropdownMenuLabel>Access ends</DropdownMenuLabel>
                        <DropdownMenuItem onClick={() => void accessFor(u, 7)}>
                          <CalendarClock /> In 7 days
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => void accessFor(u, 30)}>
                          <CalendarClock /> In 30 days
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => void accessFor(u, 365)}>
                          <CalendarClock /> In 1 year
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => setDateFor(u)}>
                          <CalendarClock /> Pick a date…
                        </DropdownMenuItem>
                        {u.accessUntil && (
                          <DropdownMenuItem onClick={() => void update(u, { accessUntil: null }, `${label(u)} has no end date`)}>
                            <InfinityIcon /> No end date
                          </DropdownMenuItem>
                        )}
                      </DropdownMenuGroup>

                      {owner && u.access !== "PENDING" && (
                        <>
                          <DropdownMenuSeparator />
                          {u.role === "ADMIN" ? (
                            <DropdownMenuItem onClick={() => void update(u, { role: "USER" }, `${label(u)} is no longer an admin`)}>
                              <ShieldOff /> Remove admin
                            </DropdownMenuItem>
                          ) : (
                            <DropdownMenuItem onClick={() => void update(u, { role: "ADMIN" }, `${label(u)} is now an admin`)}>
                              <ShieldCheck /> Make admin
                            </DropdownMenuItem>
                          )}
                        </>
                      )}

                      {(owner || u.access === "PENDING") && <DropdownMenuSeparator />}
                      {(owner || u.access === "PENDING") && (
                      <DropdownMenuItem variant="destructive" onClick={() => void remove(u)}>
                        {u.access === "PENDING" ? (
                          <>
                            <X /> Decline
                          </>
                        ) : (
                          <>
                            <Trash2 /> Delete account
                          </>
                        )}
                      </DropdownMenuItem>
                      )}
                    </DropdownMenuContent>
                  </DropdownMenu>
                )}
              </li>
            );
          })}
        </ul>
      </CardContent>

      <AddPersonDialog
        canAddAdmins={owner}
        open={adding}
        onClose={() => setAdding(false)}
        onAdded={async (name) => {
          setAdding(false);
          await queryClient.invalidateQueries({ queryKey: ["admin-users"] });
          toast.success(`${name} added. They can sign in with their phone number now.`);
        }}
      />

      <DateDialog
        request={
          dateFor && {
            key: dateFor.id,
            title: `Access for ${label(dateFor)}`,
            description: "Their access ends at the end of this day. After that they see an “access ended” page until you extend it.",
            label: "Access ends on",
            initial: dateFor.accessUntil,
          }
        }
        onClose={() => setDateFor(null)}
        onSave={async (iso) => {
          const u = dateFor;
          setDateFor(null);
          if (u) await update(u, { accessUntil: iso }, `${label(u)} has access until ${formatDate(iso)}`);
        }}
      />
    </Card>
  );
}

const SELECT =
  "h-9 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

function AddPersonDialog({
  open,
  onClose,
  onAdded,
  canAddAdmins,
}: {
  open: boolean;
  onClose: () => void;
  onAdded: (name: string) => void;
  canAddAdmins: boolean;
}) {
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      {open && (
        <DialogContent className="sm:max-w-md">
          <AddPersonForm onClose={onClose} onAdded={onAdded} canAddAdmins={canAddAdmins} />
        </DialogContent>
      )}
    </Dialog>
  );
}

/** Pre-approves someone: look them up by @username (via Telegram), or enter their numeric ID. */
function AddPersonForm({
  onClose,
  onAdded,
  canAddAdmins,
}: {
  onClose: () => void;
  onAdded: (name: string) => void;
  canAddAdmins: boolean;
}) {
  const [who, setWho] = useState("");
  const [found, setFound] = useState<ResolvedUser | null>(null);
  const [name, setName] = useState("");
  const [days, setDays] = useState(0); // 0 = no end date, -1 = custom
  const [customDate, setCustomDate] = useState("");
  const [today] = useState(() => toDateInput(new Date()));
  const [admin, setAdmin] = useState(false);
  const [busy, setBusy] = useState<"lookup" | "save" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const isId = /^\d{5,20}$/.test(who.trim());

  async function lookUp() {
    setError(null);
    setFound(null);
    setBusy("lookup");
    try {
      setFound(await resolveTelegramUser(who));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!found && !isId) return void lookUp();
    if (days === -1 && !customDate) return setError("Pick the date their access ends.");
    const person = found ?? { telegramId: who.trim(), firstName: name.trim() || null, username: null };
    setError(null);
    setBusy("save");
    try {
      await api.addUser({
        ...person,
        role: admin ? "ADMIN" : "USER",
        accessUntil: days === -1 ? endOfDay(customDate) : days > 0 ? new Date(Date.now() + days * DAY).toISOString() : null,
      });
      onAdded(person.firstName ?? (person.username ? `@${person.username}` : `User ${person.telegramId}`));
    } catch (err) {
      setError((err as Error).message);
      setBusy(null);
    }
  }

  return (
    <form onSubmit={save} className="grid gap-4">
      <DialogHeader>
        <DialogTitle>Add a person</DialogTitle>
        <DialogDescription>
          They&rsquo;re approved in advance: when they sign in with their phone number, they go straight in. No invite code
          needed.
        </DialogDescription>
      </DialogHeader>

      <div className="space-y-2">
        <Label htmlFor="add-who">Telegram username or ID</Label>
        <div className="flex gap-2">
          <Input
            id="add-who"
            placeholder="@username"
            autoComplete="off"
            spellCheck={false}
            value={who}
            onChange={(e) => {
              setWho(e.target.value);
              setFound(null);
              setError(null);
            }}
            autoFocus
          />
          {!isId && (
            <Button type="button" variant="outline" disabled={!who.trim() || busy !== null} onClick={() => void lookUp()}>
              {busy === "lookup" && <Loader2 className="animate-spin" />}
              Look up
            </Button>
          )}
        </div>
        {found ? (
          <p className="rounded-lg bg-accent/60 px-3 py-2 text-sm">
            <span className="font-medium">{found.firstName ?? "No name"}</span>
            <span className="text-muted-foreground">
              {" "}
              · @{found.username} · ID {found.telegramId}
            </span>
          </p>
        ) : (
          <p className="text-xs text-muted-foreground">
            Their @username is looked up through your Telegram. For someone without a username, enter their numeric Telegram ID.
          </p>
        )}
      </div>

      {isId && (
        <div className="space-y-2">
          <Label htmlFor="add-name">Name (optional)</Label>
          <Input id="add-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={100} />
        </div>
      )}

      <div className="space-y-2">
        <Label htmlFor="add-days">Access ends</Label>
        <select id="add-days" className={SELECT} value={days} onChange={(e) => setDays(Number(e.target.value))}>
          <option value={0}>Never</option>
          <option value={7}>In 7 days</option>
          <option value={30}>In 30 days</option>
          <option value={365}>In 1 year</option>
          <option value={-1}>Pick a date…</option>
        </select>
        {days === -1 && (
          <Input type="date" aria-label="Access end date" min={today} value={customDate} onChange={(e) => setCustomDate(e.target.value)} />
        )}
      </div>

      {canAddAdmins && (
        <label className="flex items-center gap-2 text-sm">
          <Checkbox checked={admin} onCheckedChange={(v) => setAdmin(v === true)} />
          Make them an admin
        </label>
      )}

      {error && (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      )}

      <DialogFooter>
        <Button type="button" variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={busy !== null || (!found && !isId)}>
          {busy === "save" && <Loader2 className="animate-spin" />}
          Add person
        </Button>
      </DialogFooter>
    </form>
  );
}
