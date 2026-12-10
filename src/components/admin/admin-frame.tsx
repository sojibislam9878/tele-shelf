"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Activity, LayoutDashboard, ShieldAlert, Ticket, UsersRound } from "lucide-react";
import { useAppSession } from "@/components/layout/app-session";
import { PageHeader } from "@/components/common/page-header";
import { cn } from "@/lib/utils";

const TABS = [
  { href: "/admin", label: "Overview", icon: LayoutDashboard },
  { href: "/admin/people", label: "People", icon: UsersRound },
  { href: "/admin/invites", label: "Invites", icon: Ticket },
  { href: "/admin/activity", label: "Activity", icon: Activity },
];

export function canAdmin(user: { role: string; isOwner?: boolean }) {
  return user.role === "ADMIN" || !!user.isOwner;
}

/** The admin area: its own header and tabs inside the normal app. The server checks every request too. */
export function AdminFrame({ children }: { children: ReactNode }) {
  const { user } = useAppSession();
  const pathname = usePathname();

  if (!canAdmin(user)) {
    return (
      <div className="flex flex-col items-center gap-3 px-6 py-24 text-center">
        <ShieldAlert className="size-8 text-muted-foreground" />
        <p className="text-lg font-semibold">Admins only</p>
        <p className="max-w-sm text-sm text-muted-foreground">This area is for the people who run Tele-Shelf.</p>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title="Admin"
        above={<p className="text-xs font-medium text-muted-foreground">{user.isOwner ? "Owner" : "Admin"}</p>}
      />
      <nav aria-label="Admin" className="flex gap-1 overflow-x-auto border-b px-4 md:px-8">
        {TABS.map(({ href, label, icon: Icon }) => {
          const active = href === "/admin" ? pathname === "/admin" : pathname.startsWith(href);
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "-mb-px flex shrink-0 items-center gap-2 border-b-2 px-3 py-2.5 text-sm text-muted-foreground transition-colors hover:text-foreground",
                active ? "border-primary font-semibold text-foreground" : "border-transparent",
              )}
            >
              <Icon className="size-4" />
              {label}
            </Link>
          );
        })}
      </nav>
      <div className="px-4 py-6 pb-12 md:px-8">{children}</div>
    </div>
  );
}
