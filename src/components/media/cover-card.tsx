"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { Thumb } from "@/components/files/thumb";
import { cn } from "@/lib/utils";
import type { FileDTO } from "@/types";

/** A square cover with a title under it: albums, places and the Collections page. */
export function CoverCard({
  href,
  cover,
  fallback,
  title,
  subtitle,
  className,
}: {
  href: string;
  cover: FileDTO | null | undefined;
  fallback: ReactNode;
  title: string;
  subtitle?: string;
  className?: string;
}) {
  return (
    <Link href={href} className={cn("group block min-w-0 rounded-2xl", className)}>
      <span className="block aspect-square overflow-hidden rounded-2xl bg-muted">
        {cover ? (
          <Thumb file={cover} className="size-full transition-opacity group-hover:opacity-90" iconClassName="size-8" />
        ) : (
          <span className="flex size-full items-center justify-center text-muted-foreground [&_svg]:size-9">{fallback}</span>
        )}
      </span>
      <span className="mt-2 block truncate px-0.5 text-[0.95rem] font-semibold">{title}</span>
      {subtitle && <span className="block truncate px-0.5 text-sm text-muted-foreground">{subtitle}</span>}
    </Link>
  );
}

export const CARD_GRID = "grid grid-cols-2 gap-x-3 gap-y-5 sm:grid-cols-3 md:gap-x-5 lg:grid-cols-4 xl:grid-cols-5";
