"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Bell, ChevronRight } from "lucide-react";
import { api } from "@/lib/api/client";
import { PageHeader } from "@/components/common/page-header";
import { COLLECTIONS_NAV } from "@/components/layout/nav";
import { plural } from "@/components/files/bulk-actions";

/** Mobile hub for the collections the desktop rail lists directly. */
export function CollectionsView() {
  const { data } = useQuery({ queryKey: ["collections"], queryFn: api.collections });
  const counts: Record<string, string | undefined> = data
    ? {
        "/albums": plural(data.albums.count, "album"),
        "/documents": plural(data.documents.count, "document"),
        "/screenshots": plural(data.screenshots.count, "item"),
        "/favourites": plural(data.favourites.count, "item"),
        "/people": plural(data.people.count, "person").replace("persons", "people"),
        "/places": plural(data.places.count, "place"),
      }
    : {};

  return (
    <div>
      <PageHeader title="Collections" />
      <div className="space-y-4 px-4 pb-10 md:px-8">
        <Link
          href="/updates"
          className="flex min-h-14 items-center gap-3 rounded-2xl border bg-card px-4 transition-colors hover:bg-muted/60"
        >
          <Bell className="size-5 text-primary" />
          <span className="flex-1 font-semibold">Updates</span>
          <span className="text-sm text-muted-foreground">Recently added</span>
          <ChevronRight className="size-4 text-muted-foreground" />
        </Link>
        <ul className="overflow-hidden rounded-2xl border bg-card">
          {COLLECTIONS_NAV.map(({ href, label, icon: Icon }) => (
            <li key={href} className="border-b last:border-b-0">
              <Link href={href} className="flex min-h-14 items-center gap-3 px-4 transition-colors hover:bg-muted/60">
                <Icon className="size-5 shrink-0 text-primary" />
                <span className="min-w-0 flex-1 truncate font-semibold">{label}</span>
                <span className="shrink-0 text-sm text-muted-foreground">{counts[href]}</span>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
