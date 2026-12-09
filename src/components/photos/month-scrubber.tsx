"use client";

import { useEffect, useMemo, useState } from "react";
import { cn } from "@/lib/utils";

type MonthCount = { month: string; count: number };

/**
 * Timeline on the right edge (large screens): one tick per month that has
 * photos, labelled by year. Click a tick to jump there.
 */
export function MonthScrubber({
  months,
  loaded,
  onJump,
}: {
  months: MonthCount[];
  loaded: string[];
  onJump: (month: string) => void;
}) {
  const [current, setCurrent] = useState<string | null>(null);
  const [hover, setHover] = useState<string | null>(null);

  // Highlight the month at the top of the viewport.
  useEffect(() => {
    const sections = [...document.querySelectorAll<HTMLElement>("[data-month]")];
    if (!sections.length) return;
    const visible = new Map<string, number>();
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          const m = (e.target as HTMLElement).dataset.month!;
          if (e.isIntersecting) visible.set(m, e.boundingClientRect.top);
          else visible.delete(m);
        }
        const top = [...visible.entries()].sort((a, b) => a[1] - b[1])[0];
        if (top) setCurrent(top[0]);
      },
      { rootMargin: "-80px 0px -60% 0px" },
    );
    sections.forEach((s) => io.observe(s));
    return () => io.disconnect();
  }, [loaded]);

  const max = useMemo(() => Math.max(...months.map((m) => m.count)), [months]);
  const label = (month: string) => {
    const [y, m] = month.split("-").map(Number);
    return new Date(y, m - 1, 1).toLocaleDateString(undefined, { month: "short", year: "numeric" });
  };

  return (
    <nav
      aria-label="Timeline"
      className="sticky top-0 hidden h-screen w-16 shrink-0 flex-col py-20 pr-3 lg:flex"
      onMouseLeave={() => setHover(null)}
    >
      <ol className="relative flex min-h-0 flex-1 flex-col">
        {months.map(({ month, count }, i) => {
          const year = month.slice(0, 4);
          const firstOfYear = i === 0 || months[i - 1].month.slice(0, 4) !== year;
          const active = month === current;
          return (
            <li key={month} className="relative flex min-h-0 flex-1 items-center justify-end">
              {firstOfYear && (
                <span className="absolute -top-2 right-0 text-xs font-semibold text-muted-foreground">{year}</span>
              )}
              <button
                type="button"
                onClick={() => onJump(month)}
                onMouseEnter={() => setHover(month)}
                onFocus={() => setHover(month)}
                aria-label={`${label(month)}, ${count} items`}
                aria-current={active ? "true" : undefined}
                className="group flex h-full max-h-6 min-h-1 w-full items-center justify-end"
              >
                <span
                  className={cn(
                    "h-[3px] rounded-full transition-colors",
                    active ? "bg-primary" : "bg-border group-hover:bg-muted-foreground",
                  )}
                  // Tick length hints at how many photos the month holds.
                  style={{ width: `${8 + Math.round((count / max) * 16)}px` }}
                />
              </button>
              {hover === month && (
                <span className="pointer-events-none absolute right-full mr-2 rounded-full bg-foreground px-2.5 py-1 text-xs whitespace-nowrap text-background shadow">
                  {label(month)}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
