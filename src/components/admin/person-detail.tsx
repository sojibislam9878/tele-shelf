"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Copy, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { api } from "@/lib/api/client";
import { formatAgo, formatBytes, formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { Access, AdminUserDetailDTO } from "@/types";
import { AreaChart, BarList, ColumnChart, DataTable, StatTile, type Point } from "./charts";
import { ActivityRow } from "./activity-feed";

const shortDay = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone: "UTC" });
const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;
const pct = (part: number, whole: number) => (whole ? `${Math.round((part / whole) * 100)}%` : "–");
const dateOr = (iso: string | null, none = "Never") => (iso ? formatDate(iso) : none);

const ACCESS: Record<Access, { text: string; className: string }> = {
  ACTIVE: { text: "Active", className: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400" },
  PENDING: { text: "Waiting", className: "bg-amber-500/15 text-amber-700 dark:text-amber-400" },
  SUSPENDED: { text: "Paused", className: "bg-muted text-muted-foreground" },
  EXPIRED: { text: "Expired", className: "bg-destructive/10 text-destructive" },
};

/** One fact: a label and its value, in a definition list. */
function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 truncate text-sm font-medium">{children}</dd>
    </div>
  );
}

function Section({ title, description, children, className }: { title: string; description?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <Card className={className}>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        {description && <CardDescription>{description}</CardDescription>}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

/** Reads ?id= from the URL. */
export function PersonDetailFromUrl() {
  const id = useSearchParams().get("id") ?? "";
  return <PersonDetail id={id} />;
}

/** Everything about one person, for owners and admins. Counts, sizes and dates; never their files. */
export function PersonDetail({ id }: { id: string }) {
  const { data, error } = useQuery({ queryKey: ["admin-user", id], queryFn: () => api.adminUser(id), enabled: !!id, refetchInterval: 60_000 });

  const back = (
    <Link href="/admin/people" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground">
      <ArrowLeft className="size-4" /> People
    </Link>
  );

  if (!id) {
    return (
      <div className="space-y-4">
        {back}
        <p className="text-sm text-muted-foreground">No person chosen. Pick someone in People.</p>
      </div>
    );
  }
  if (error) {
    return (
      <div className="space-y-4">
        {back}
        <p className="text-sm text-destructive">{(error as Error).message}</p>
      </div>
    );
  }
  if (!data) {
    return (
      <div className="space-y-4">
        {back}
        <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
          <Loader2 className="size-4 animate-spin" /> Loading…
        </p>
      </div>
    );
  }
  return (
    <div className="space-y-6">
      {back}
      <Report data={data} />
    </div>
  );
}

function Report({ data }: { data: AdminUserDetailDTO }) {
  const { user, storage, timeline, library, processing, activity } = data;
  const name = user.firstName ?? (user.username ? `@${user.username}` : `Telegram user ${user.telegramId}`);
  const days = timeline.days;
  const last30 = days.slice(-30);
  const uploads30 = last30.reduce((n, d) => n + d.uploads, 0);
  const bytes30 = last30.reduce((n, d) => n + Number(d.uploadedBytes), 0);
  const uploads90 = days.reduce((n, d) => n + d.uploads, 0);

  const uploadPoints: Point[] = days.map((d) => ({ key: d.day, label: shortDay(d.day), value: d.uploads, display: plural(d.uploads, "file") }));
  const storagePoints: Point[] = days.map((d) => ({
    key: d.day,
    label: shortDay(d.day),
    value: Number(d.storageBytes),
    display: formatBytes(d.storageBytes),
  }));

  const joinedVia = user.invite
    ? `Invite ${user.invite.note ? `“${user.invite.note}”` : user.invite.code}`
    : user.isOwner
      ? "Owner"
      : "Approved or added by an admin";

  async function copyId() {
    try {
      await navigator.clipboard.writeText(user.telegramId);
      toast.success("Telegram ID copied");
    } catch {
      toast.error("Couldn't copy");
    }
  }

  return (
    <>
      {/* Who they are */}
      <Card>
        <CardContent className="space-y-5 pt-6">
          <div className="flex flex-wrap items-center gap-4">
            <span className="grid size-14 shrink-0 place-items-center rounded-full bg-accent text-xl font-semibold text-primary" aria-hidden>
              {name.replace(/^@/, "").charAt(0).toUpperCase()}
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="flex flex-wrap items-center gap-2 text-xl font-semibold tracking-[-0.01em]">
                <span className="truncate">{name}</span>
                {user.isMe && <span className="text-sm font-normal text-muted-foreground">(you)</span>}
                {user.isOwner ? (
                  <span className="rounded-full bg-primary px-2 py-0.5 text-xs font-medium text-primary-foreground">Owner</span>
                ) : (
                  user.role === "ADMIN" && <span className="rounded-full bg-primary/15 px-2 py-0.5 text-xs font-medium text-primary">Admin</span>
                )}
                <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium", ACCESS[user.access].className)}>{ACCESS[user.access].text}</span>
              </h2>
              <p className="mt-0.5 flex items-center gap-1.5 text-sm text-muted-foreground">
                {user.online ? (
                  <>
                    <span className="size-2 rounded-full bg-emerald-500" aria-hidden /> Online now
                  </>
                ) : user.lastActiveAt ? (
                  `Last seen ${formatAgo(user.lastActiveAt)}`
                ) : (
                  "Hasn't used the app yet"
                )}
                {user.username && user.firstName ? ` · @${user.username}` : ""}
              </p>
            </div>
          </div>

          <dl className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3 lg:grid-cols-4">
            <Fact label="Telegram ID">
              <button type="button" onClick={() => void copyId()} className="inline-flex items-center gap-1.5 tabular-nums transition-colors hover:text-primary" title="Copy">
                {user.telegramId} <Copy className="size-3.5 text-muted-foreground" />
              </button>
            </Fact>
            <Fact label="Joined">{formatDate(user.createdAt)}</Fact>
            <Fact label="Joined with">{joinedVia}</Fact>
            <Fact label="Access ends">{user.accessUntil ? formatDate(user.accessUntil) : "No end date"}</Fact>
            <Fact label="Last seen">{user.lastActiveAt ? new Date(user.lastActiveAt).toLocaleString() : "Never"}</Fact>
            <Fact label="Storage channel">{user.storageReady ? "Set up" : "Not set up yet"}</Fact>
            <Fact label="Locked Folder">{user.vaultSetUp ? "Set up" : "Not set up"}</Fact>
            <Fact label="Account last changed">{formatDate(user.updatedAt)}</Fact>
          </dl>
        </CardContent>
      </Card>

      {/* Headline numbers */}
      <section aria-label="Key numbers" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Storage used" value={formatBytes(storage.bytes)} sub={`Largest file ${formatBytes(storage.largestBytes)}`} />
        <StatTile label="Files" value={storage.count.toLocaleString()} sub={`Average ${formatBytes(storage.averageBytes)}`} />
        <StatTile label="Uploaded, last 30 days" value={uploads30.toLocaleString()} sub={formatBytes(bytes30)} />
        <StatTile
          label="Days with uploads"
          value={timeline.activeDays.toLocaleString()}
          sub={timeline.lastUpload ? `Last upload ${formatAgo(timeline.lastUpload)}` : "No uploads yet"}
        />
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="Uploads" description={`${plural(uploads90, "file")} in the last 90 days`}>
          <ColumnChart points={uploadPoints} label={`Files uploaded per day, last 90 days. Total ${uploads90}.`} />
          <DataTable
            caption="Files uploaded per day"
            columns={["Day", "Files", "Size"]}
            rows={[...days].reverse().map((d) => [shortDay(d.day), d.uploads, formatBytes(d.uploadedBytes)])}
          />
        </Section>

        <Section title="Storage" description="Total size over the last 90 days">
          <AreaChart points={storagePoints} label={`Storage over the last 90 days, now ${formatBytes(storage.bytes)}.`} />
          <DataTable
            caption="Storage per day"
            columns={["Day", "Storage"]}
            rows={[...days].reverse().map((d) => [shortDay(d.day), formatBytes(d.storageBytes)])}
          />
        </Section>

        <Section title="What's stored" description="By type, not counting the Bin">
          <BarList
            rows={[
              { label: "Photos", ...storage.kinds.photos },
              { label: "Videos", ...storage.kinds.videos },
              { label: "Documents", ...storage.kinds.documents },
              { label: "Audio", ...storage.kinds.audio },
              { label: "Locked Folder", ...storage.vault },
            ]
              .filter((r) => r.count > 0)
              .map((r) => ({ label: r.label, value: Number(r.bytes), display: formatBytes(r.bytes), sub: plural(r.count, "file") }))}
          />
          {storage.count === 0 && <p className="text-sm text-muted-foreground">Nothing stored yet.</p>}
          <p className="mt-4 text-sm text-muted-foreground">
            Bin: {plural(storage.bin.count, "file")} ({formatBytes(storage.bin.bytes)}), deleted for good after 30 days.
          </p>
        </Section>

        <Section title="File types" description="Most storage first. Locked Folder files are encrypted and not included.">
          {storage.types.length ? (
            <BarList
              rows={storage.types.map((t) => ({ label: t.mime, value: Number(t.bytes), display: formatBytes(t.bytes), sub: plural(t.count, "file") }))}
            />
          ) : (
            <p className="text-sm text-muted-foreground">No files yet.</p>
          )}
        </Section>

        <Section title="Library" description="How they organise things">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <StatTile label="Folders" value={library.folders} sub={library.vaultFolders ? `+${library.vaultFolders} locked` : undefined} />
            <StatTile label="Albums" value={library.albums} sub={plural(library.albumItems, "item")} />
            <StatTile label="Favourites" value={storage.starred} />
            <StatTile label="Archived" value={storage.archived} />
            <StatTile label="People" value={library.people} sub={`${library.namedPeople} named · ${library.hiddenPeople} hidden`} />
            <StatTile label="Faces found" value={library.faces.toLocaleString()} />
          </div>
        </Section>

        <Section
          title="Places"
          description={
            library.withLocation
              ? `${plural(library.withLocation, "photo")} with a location · ${plural(library.countries.length, "country", "countries")} · ${plural(library.cities, "city", "cities")}`
              : "No photos with a location"
          }
        >
          {library.countries.length > 0 ? (
            <BarList rows={library.countries.slice(0, 6).map((c) => ({ label: c.country, value: c.count, display: plural(c.count, "photo") }))} />
          ) : (
            <p className="text-sm text-muted-foreground">Photos with GPS data show up here by country.</p>
          )}
        </Section>

        <Section title="Dates">
          <dl className="grid grid-cols-2 gap-x-6 gap-y-4">
            <Fact label="First upload">{dateOr(timeline.firstUpload)}</Fact>
            <Fact label="Latest upload">{dateOr(timeline.lastUpload)}</Fact>
            <Fact label="Oldest photo taken">{dateOr(timeline.oldestPhoto, "Unknown")}</Fact>
            <Fact label="Newest photo taken">{dateOr(timeline.newestPhoto, "Unknown")}</Fact>
          </dl>
        </Section>

        <Section title="Telegram" description="What's in their storage channel">
          <dl className="grid grid-cols-2 gap-x-6 gap-y-4">
            <Fact label="Messages">{storage.telegramMessages.toLocaleString()}</Fact>
            <Fact label="Files split into parts">{storage.splitFiles.toLocaleString()}</Fact>
            <Fact label="Thumbnails">{processing.thumbnails.toLocaleString()}</Fact>
            <Fact label="Largest file">{formatBytes(storage.largestBytes)}</Fact>
          </dl>
        </Section>

        <Section title="Processing" description={`Of ${plural(processing.images, "photo")} (not in the Locked Folder)`}>
          <BarList
            rows={[
              { label: "Photo details read (date, place)", n: processing.metaScanned },
              { label: "Checked for faces", n: processing.facesScanned },
            ].map((r) => ({ label: r.label, value: r.n, display: pct(r.n, processing.images), sub: `${r.n.toLocaleString()} of ${processing.images.toLocaleString()}` }))}
          />
        </Section>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Activity</CardTitle>
          <CardDescription>Things that happened to this account, and changes they made as an admin</CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          {activity.length ? (
            <ul className="divide-y border-t">
              {activity.map((a) => (
                <ActivityRow key={a.id} item={a} />
              ))}
            </ul>
          ) : (
            <p className="px-6 pb-6 text-sm text-muted-foreground">Nothing recorded yet.</p>
          )}
        </CardContent>
      </Card>

      <p className="text-xs text-muted-foreground">
        Downloads, devices and IP addresses aren&apos;t recorded, so they&apos;re not shown. File names and photos are never shown here.
      </p>
    </>
  );
}
