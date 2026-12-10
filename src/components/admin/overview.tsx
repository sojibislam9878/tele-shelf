"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { api } from "@/lib/api/client";
import { formatBytes } from "@/lib/format";
import { AreaChart, BarList, ColumnChart, DataTable, StatTile, type Point } from "./charts";
import { ActivityRow } from "./activity-feed";

const shortDay = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone: "UTC" });
const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;

export function AdminOverview() {
  const { data, error } = useQuery({ queryKey: ["admin-stats"], queryFn: api.adminStats, refetchInterval: 60_000 });
  const recent = useQuery({ queryKey: ["admin-activity-recent"], queryFn: () => api.activity(), refetchInterval: 60_000 });

  if (error) return <p className="text-sm text-destructive">{(error as Error).message}</p>;
  if (!data) {
    return (
      <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
        <Loader2 className="size-4 animate-spin" /> Loading the numbers…
      </p>
    );
  }

  const { people, files, days, invites } = data;
  const uploads: Point[] = days.map((d) => ({ key: d.day, label: shortDay(d.day), value: d.uploads, display: plural(d.uploads, "file") }));
  const storage: Point[] = days.map((d) => ({
    key: d.day,
    label: shortDay(d.day),
    value: Number(d.storageBytes),
    display: formatBytes(d.storageBytes),
  }));
  const uploads30 = days.reduce((n, d) => n + d.uploads, 0);
  const signups30 = days.reduce((n, d) => n + d.signups, 0);
  const limited = people.SUSPENDED + people.EXPIRED;

  return (
    <div className="space-y-6">
      <section aria-label="Key numbers" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile
          label="People"
          value={people.total}
          sub={`${people.activeWeek} used it this week · ${people.admins} admin${people.admins === 1 ? "" : "s"}`}
          href="/admin/people"
        />
        <StatTile
          label="Waiting for approval"
          value={people.PENDING}
          sub={people.PENDING ? "Review them in People" : "No one is waiting"}
          href="/admin/people"
          highlight={people.PENDING > 0}
        />
        <StatTile label="Files stored" value={files.count.toLocaleString()} sub={`${data.uploadsThisWeek} uploaded this week`} />
        <StatTile label="Storage used" value={formatBytes(files.bytes)} sub="In everyone's own Telegram" />
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Uploads</CardTitle>
            <CardDescription>{plural(uploads30, "file")} in the last 30 days</CardDescription>
          </CardHeader>
          <CardContent>
            <ColumnChart points={uploads} label={`Files uploaded per day, last 30 days. Total ${uploads30}.`} />
            <DataTable
              caption="Files uploaded per day"
              columns={["Day", "Files", "Size"]}
              rows={days.map((d) => [shortDay(d.day), d.uploads, formatBytes(d.uploadedBytes)])}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Storage</CardTitle>
            <CardDescription>Total size over the last 30 days</CardDescription>
          </CardHeader>
          <CardContent>
            <AreaChart points={storage} label={`Total storage over the last 30 days, now ${formatBytes(files.bytes)}.`} />
            <DataTable
              caption="Total storage per day"
              columns={["Day", "Storage"]}
              rows={days.map((d) => [shortDay(d.day), formatBytes(d.storageBytes)])}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>What&rsquo;s stored</CardTitle>
            <CardDescription>By type, everyone together</CardDescription>
          </CardHeader>
          <CardContent>
            <BarList
              rows={(["photos", "videos", "documents"] as const).map((k) => ({
                label: k[0].toUpperCase() + k.slice(1),
                value: Number(files.kinds[k].bytes),
                display: formatBytes(files.kinds[k].bytes),
                sub: plural(files.kinds[k].count, "file"),
              }))}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Access</CardTitle>
            <CardDescription>
              {signups30 ? `${plural(signups30, "new account")} in the last 30 days` : "No new accounts in the last 30 days"}
            </CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-2 gap-3">
            <StatTile label="Active" value={people.ACTIVE} />
            <StatTile label="Paused or expired" value={limited} href={limited ? "/admin/people" : undefined} />
            <StatTile label="Open invites" value={invites.open} sub={`${invites.used} used · ${invites.expired} expired`} href="/admin/invites" />
            <StatTile label="Waiting" value={people.PENDING} href={people.PENDING ? "/admin/people" : undefined} />
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex-row items-center justify-between">
          <div>
            <CardTitle>Recent activity</CardTitle>
            <CardDescription>Sign-ups, approvals and admin changes</CardDescription>
          </div>
          <Link href="/admin/activity" className="text-sm font-medium text-primary transition-colors hover:text-primary/80">
            See all
          </Link>
        </CardHeader>
        <CardContent className="p-0">
          {recent.data && recent.data.items.length > 0 ? (
            <ul className="divide-y border-t">
              {recent.data.items.slice(0, 6).map((a) => (
                <ActivityRow key={a.id} item={a} />
              ))}
            </ul>
          ) : (
            <p className="px-6 pb-6 text-sm text-muted-foreground">{recent.data ? "Nothing yet." : "Loading…"}</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
