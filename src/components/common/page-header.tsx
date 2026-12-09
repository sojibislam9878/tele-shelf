"use client";

import type { ReactNode } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Sticky page header. While items are selected, the selection bar takes its
 * place, so actions only appear once there is something to act on.
 */
export function PageHeader({
  title,
  above,
  actions,
  selection,
  className,
}: {
  title: ReactNode;
  above?: ReactNode; // e.g. breadcrumbs
  actions?: ReactNode;
  selection?: { count: number; onClear: () => void; actions: ReactNode } | null;
  className?: string;
}) {
  const selecting = !!selection && selection.count > 0;
  return (
    <header
      className={cn(
        "sticky top-0 z-20 flex min-h-16 items-center gap-2 px-4 py-2 backdrop-blur md:min-h-[4.5rem] md:px-8",
        selecting ? "bg-accent/95 text-accent-foreground" : "bg-background/90",
        className,
      )}
    >
      {selecting ? (
        <>
          <Button size="icon" variant="ghost" onClick={selection.onClear} aria-label="Clear selection">
            <X />
          </Button>
          <p className="flex-1 text-base font-semibold" aria-live="polite">
            {selection.count} selected
          </p>
          <div className="flex items-center gap-1">{selection.actions}</div>
        </>
      ) : (
        <>
          <div className="min-w-0 flex-1">
            {above}
            <h1 className="truncate text-xl font-semibold tracking-[-0.01em] md:text-2xl">{title}</h1>
          </div>
          <div className="flex items-center gap-2">{actions}</div>
        </>
      )}
    </header>
  );
}

/** An action in the selection bar: icon + label (label hidden on small screens). */
export function BarAction({
  icon,
  label,
  onClick,
  disabled,
}: {
  icon: ReactNode;
  label: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <Button variant="ghost" onClick={onClick} disabled={disabled} aria-label={label} title={label} className="hover:bg-background/60">
      {icon}
      <span className="hidden sm:inline">{label}</span>
    </Button>
  );
}
