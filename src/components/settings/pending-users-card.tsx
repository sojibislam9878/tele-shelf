"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { api } from "@/lib/api/client";
import { formatDate } from "@/lib/format";
import { confirmDialog } from "@/components/common/dialogs";
import type { PendingUserDTO } from "@/types";

const label = (u: PendingUserDTO) => u.firstName ?? (u.username ? `@${u.username}` : `Telegram user ${u.telegramId}`);

/** Admin: people who signed in with Telegram but haven't verified an invite. */
export function PendingUsersCard() {
  const queryClient = useQueryClient();
  const { data } = useQuery({ queryKey: ["pending-users"], queryFn: api.pendingUsers, refetchInterval: 60_000 });
  const users = data?.users ?? [];

  async function run(action: () => Promise<unknown>, done: string) {
    try {
      await action();
      await queryClient.invalidateQueries({ queryKey: ["pending-users"] });
      toast.success(done);
    } catch (err) {
      toast.error((err as Error).message);
    }
  }

  async function reject(u: PendingUserDTO) {
    const ok = await confirmDialog({
      title: `Decline ${label(u)}?`,
      description: "Their pending account is removed and they're signed out. They could sign in again later and wait for approval.",
      action: "Decline",
      destructive: true,
    });
    if (ok) await run(() => api.rejectUser(u.id), "Request declined");
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Waiting for verification{users.length > 0 && ` (${users.length})`}</CardTitle>
        <CardDescription>People who signed in with Telegram without an invite code. Approve them to let them in.</CardDescription>
      </CardHeader>
      <CardContent>
        <ul className="divide-y rounded-xl border text-sm">
          {users.length === 0 && <li className="p-3 text-muted-foreground">No one is waiting.</li>}
          {users.map((u) => (
            <li key={u.id} className="flex items-center gap-2 p-3">
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{label(u)}</p>
                <p className="truncate text-xs text-muted-foreground">
                  {u.username && u.firstName ? `@${u.username} · ` : ""}since {formatDate(u.createdAt)}
                </p>
              </div>
              <Button size="sm" onClick={() => void run(() => api.approveUser(u.id), `${label(u)} approved`)}>
                <Check /> Approve
              </Button>
              <Button size="icon-sm" variant="ghost" aria-label={`Decline ${label(u)}`} title="Decline" onClick={() => void reject(u)}>
                <X />
              </Button>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
