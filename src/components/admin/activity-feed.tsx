"use client";

import type { ReactNode } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import {
  CalendarClock,
  Check,
  Hourglass,
  Infinity as InfinityIcon,
  Loader2,
  PauseCircle,
  Pencil,
  PlayCircle,
  RefreshCw,
  ShieldCheck,
  Ticket,
  Trash2,
  UserPlus,
  X,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { api } from "@/lib/api/client";
import { formatAgo, formatDate } from "@/lib/format";
import type { ActivityDTO } from "@/types";

const B = ({ children }: { children: ReactNode }) => <span className="font-medium text-foreground">{children}</span>;

/** Turns a stored event into an icon and a sentence. Unknown types still show, plainly. */
export function describe(a: ActivityDTO): { icon: LucideIcon; text: ReactNode } {
  const d = a.data ?? {};
  const actor = <B>{d.actorName ?? "Someone"}</B>;
  const target = <B>{d.targetName ?? "a deleted account"}</B>;
  const invite = d.inviteNote ? <>invite &ldquo;{d.inviteNote}&rdquo;</> : <>invite {d.inviteCode}</>;
  const until = d.until ? formatDate(d.until) : null;
  switch (a.type) {
    case "user.joined":
      return { icon: UserPlus, text: <>{target} joined{d.inviteCode ? <> with {invite}</> : null}</> };
    case "user.waiting":
      return { icon: Hourglass, text: <>{target} signed in and is waiting for approval</> };
    case "user.activated":
      return { icon: Check, text: <>{target} verified their account with an invite code</> };
    case "user.added":
      return {
        icon: UserPlus,
        text: (
          <>
            {actor} added {target}
            {d.role === "ADMIN" ? " as an admin" : ""}
            {until ? `, access until ${until}` : ""}
          </>
        ),
      };
    case "user.approved":
      return { icon: Check, text: <>{actor} approved {target}</> };
    case "user.declined":
      return { icon: X, text: <>{actor} declined {target}</> };
    case "user.paused":
      return { icon: PauseCircle, text: <>{actor} paused {target}&rsquo;s access</> };
    case "user.restored":
      return { icon: PlayCircle, text: <>{actor} restored {target}&rsquo;s access</> };
    case "user.access_until":
      return { icon: CalendarClock, text: <>{actor} set {target}&rsquo;s access to end {until}</> };
    case "user.access_unlimited":
      return { icon: InfinityIcon, text: <>{actor} removed the end date for {target}</> };
    case "user.role":
      return {
        icon: ShieldCheck,
        text: d.role === "ADMIN" ? <>{actor} made {target} an admin</> : <>{actor} removed {target} as admin</>,
      };
    case "user.deleted":
      return { icon: Trash2, text: <>{actor} deleted {target}&rsquo;s account</> };
    case "invite.created":
      return { icon: Ticket, text: <>{actor} created {invite}{until ? `, valid until ${until}` : ""}</> };
    case "invite.regenerated":
      return { icon: RefreshCw, text: <>{actor} issued a new code for {invite}</> };
    case "invite.expiry":
      return { icon: CalendarClock, text: <>{actor} changed {invite} to {until ? `expire ${until}` : "never expire"}</> };
    case "invite.note":
      return { icon: Pencil, text: <>{actor} renamed an invite to &ldquo;{d.inviteNote}&rdquo;</> };
    case "invite.deleted":
      return { icon: Trash2, text: <>{actor} deleted {invite}</> };
    default:
      return { icon: Ticket, text: a.type };
  }
}

export function ActivityRow({ item }: { item: ActivityDTO }) {
  const { icon: Icon, text } = describe(item);
  return (
    <li className="flex items-start gap-3 p-3 text-sm">
      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-accent text-primary">
        <Icon className="size-4" />
      </span>
      <p className="min-w-0 flex-1 pt-1.5 text-muted-foreground">{text}</p>
      <time dateTime={item.createdAt} title={new Date(item.createdAt).toLocaleString()} className="shrink-0 pt-1.5 text-xs text-muted-foreground">
        {formatAgo(item.createdAt)}
      </time>
    </li>
  );
}

/** Everything that happened, newest first. */
export function ActivityFeed() {
  const { data, error, fetchNextPage, hasNextPage, isFetchingNextPage } = useInfiniteQuery({
    queryKey: ["admin-activity"],
    queryFn: ({ pageParam }) => api.activity(pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => (last.more ? last.items.at(-1)?.createdAt : undefined),
    refetchInterval: 60_000,
  });
  const items = data?.pages.flatMap((p) => p.items) ?? [];

  if (error) return <p className="text-sm text-destructive">{(error as Error).message}</p>;

  return (
    <Card>
      <CardContent className="p-0">
        {!data ? (
          <p className="flex items-center gap-2 p-4 text-sm text-muted-foreground" role="status">
            <Loader2 className="size-4 animate-spin" /> Loading activity…
          </p>
        ) : items.length === 0 ? (
          <p className="p-4 text-sm text-muted-foreground">
            Nothing yet. Sign-ups, approvals, invites and other admin changes will show here.
          </p>
        ) : (
          <ul className="divide-y">
            {items.map((a) => (
              <ActivityRow key={a.id} item={a} />
            ))}
          </ul>
        )}
        {hasNextPage && (
          <div className="border-t p-3">
            <Button variant="outline" className="w-full" disabled={isFetchingNextPage} onClick={() => void fetchNextPage()}>
              {isFetchingNextPage && <Loader2 className="animate-spin" />}
              Show older
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
