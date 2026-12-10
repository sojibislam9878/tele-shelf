"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";

/** Width of an element, kept current, so SVG charts draw at real pixels (no stretched corners). */
function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

/** A headline number. Not a chart: one value doesn't need axes. */
export function StatTile({
  label,
  value,
  sub,
  href,
  highlight,
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  href?: string;
  highlight?: boolean;
}) {
  const body = (
    <>
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="mt-1 text-3xl font-semibold tracking-[-0.02em] tabular-nums">{value}</p>
      {sub && <p className="mt-1 text-xs text-muted-foreground">{sub}</p>}
    </>
  );
  const cls = cn(
    "block rounded-2xl border bg-card p-4 transition-colors",
    highlight && "border-primary/40 bg-primary/5",
    href && "hover:border-primary/50",
  );
  return href ? (
    <Link href={href} className={cls}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}

export type Point = { key: string; label: string; value: number; display: string };

const H = 180; // plot height
const PAD = { top: 16, right: 8, bottom: 24, left: 8 };

function axisTicks(points: Point[]) {
  // First, middle and last labels only: enough to orient, never crowded.
  if (points.length < 3) return points.map((_, i) => i);
  return [0, Math.floor((points.length - 1) / 2), points.length - 1];
}

function Tooltip({ x, width, children }: { x: number; width: number; children: ReactNode }) {
  const left = Math.min(Math.max(x, 70), width - 70);
  return (
    <div
      role="status"
      className="pointer-events-none absolute top-0 z-10 -translate-x-1/2 rounded-lg border bg-popover px-2.5 py-1.5 text-xs whitespace-nowrap text-popover-foreground shadow-md"
      style={{ left }}
    >
      {children}
    </div>
  );
}

/** Vertical bars over time; one series, so no legend. Hover shows the exact value. */
export function ColumnChart({ points, label }: { points: Point[]; label: string }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...points.map((p) => p.value));
  const plotW = Math.max(0, width - PAD.left - PAD.right);
  const slot = points.length ? plotW / points.length : 0;
  const gap = 2;
  const barW = Math.max(1, slot - gap);
  const y = (v: number) => PAD.top + (H - PAD.top - PAD.bottom) * (1 - v / max);
  const base = H - PAD.bottom;

  return (
    <div ref={ref} className="relative">
      {width > 0 && (
        <svg width={width} height={H} role="img" aria-label={label} onMouseLeave={() => setHover(null)}>
          {/* Recessive guides: the baseline and the max line. */}
          <line x1={PAD.left} x2={width - PAD.right} y1={base} y2={base} className="stroke-border" />
          <line x1={PAD.left} x2={width - PAD.right} y1={y(max)} y2={y(max)} className="stroke-border" strokeDasharray="2 4" />
          {points.map((p, i) => {
            const x = PAD.left + i * slot + gap / 2;
            const top = y(p.value);
            const h = base - top;
            const r = Math.min(4, barW / 2, h);
            return (
              <g key={p.key}>
                {p.value > 0 && (
                  // Rounded data end, square at the baseline.
                  <path
                    d={`M${x},${base} V${top + r} Q${x},${top} ${x + r},${top} H${x + barW - r} Q${x + barW},${top} ${x + barW},${top + r} V${base} Z`}
                    className={cn("fill-primary transition-opacity", hover !== null && hover !== i && "opacity-40")}
                  />
                )}
                {/* Hit target: the whole column, taller than the mark. */}
                <rect
                  x={PAD.left + i * slot}
                  y={PAD.top}
                  width={slot}
                  height={base - PAD.top}
                  fill="transparent"
                  onMouseEnter={() => setHover(i)}
                />
              </g>
            );
          })}
          {axisTicks(points).map((i) => (
            <text
              key={i}
              x={PAD.left + i * slot + slot / 2}
              y={H - 6}
              textAnchor={i === 0 ? "start" : i === points.length - 1 ? "end" : "middle"}
              className="fill-muted-foreground text-[11px]"
            >
              {points[i].label}
            </text>
          ))}
        </svg>
      )}
      {hover !== null && points[hover] && (
        <Tooltip x={PAD.left + hover * slot + slot / 2} width={width}>
          <span className="text-muted-foreground">{points[hover].label}</span>{" "}
          <span className="font-medium tabular-nums">{points[hover].display}</span>
        </Tooltip>
      )}
    </div>
  );
}

/** A running total over time: 2px line, soft fill, crosshair on hover. */
export function AreaChart({ points, label }: { points: Point[]; label: string }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...points.map((p) => p.value));
  const plotW = Math.max(0, width - PAD.left - PAD.right);
  const x = (i: number) => PAD.left + (points.length > 1 ? (i / (points.length - 1)) * plotW : plotW / 2);
  const y = (v: number) => PAD.top + (H - PAD.top - PAD.bottom) * (1 - v / max);
  const base = H - PAD.bottom;
  const line = points.map((p, i) => `${i ? "L" : "M"}${x(i)},${y(p.value)}`).join(" ");

  function onMove(e: React.MouseEvent<SVGSVGElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const rel = (e.clientX - rect.left - PAD.left) / Math.max(1, plotW);
    setHover(Math.min(points.length - 1, Math.max(0, Math.round(rel * (points.length - 1)))));
  }

  return (
    <div ref={ref} className="relative">
      {width > 0 && points.length > 0 && (
        <svg width={width} height={H} role="img" aria-label={label} onMouseMove={onMove} onMouseLeave={() => setHover(null)}>
          <line x1={PAD.left} x2={width - PAD.right} y1={base} y2={base} className="stroke-border" />
          <path d={`${line} L${x(points.length - 1)},${base} L${x(0)},${base} Z`} className="fill-primary/10" />
          <path d={line} fill="none" strokeWidth={2} strokeLinejoin="round" className="stroke-primary" />
          {hover !== null && (
            <>
              <line x1={x(hover)} x2={x(hover)} y1={PAD.top} y2={base} className="stroke-muted-foreground/40" />
              <circle cx={x(hover)} cy={y(points[hover].value)} r={4.5} strokeWidth={2} className="fill-primary stroke-background" />
            </>
          )}
          {axisTicks(points).map((i) => (
            <text
              key={i}
              x={x(i)}
              y={H - 6}
              textAnchor={i === 0 ? "start" : i === points.length - 1 ? "end" : "middle"}
              className="fill-muted-foreground text-[11px]"
            >
              {points[i].label}
            </text>
          ))}
        </svg>
      )}
      {hover !== null && points[hover] && (
        <Tooltip x={x(hover)} width={width}>
          <span className="text-muted-foreground">{points[hover].label}</span>{" "}
          <span className="font-medium tabular-nums">{points[hover].display}</span>
        </Tooltip>
      )}
    </div>
  );
}

/** Share of a whole as labelled horizontal bars: label and value in text, bar for magnitude. */
export function BarList({ rows }: { rows: { label: string; value: number; display: string; sub?: string }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="space-y-3">
      {rows.map((r) => (
        <li key={r.label} className="text-sm">
          <div className="mb-1 flex items-baseline justify-between gap-2">
            <span className="font-medium">{r.label}</span>
            <span className="text-muted-foreground tabular-nums">
              {r.display}
              {r.sub && <span className="ml-2 text-xs">{r.sub}</span>}
            </span>
          </div>
          <div className="h-2 rounded-full bg-muted">
            <div className="h-full rounded-full bg-primary" style={{ width: `${(r.value / max) * 100}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** The same numbers as a table, for screen readers and exact reading. */
export function DataTable({ caption, columns, rows }: { caption: string; columns: string[]; rows: (string | number)[][] }) {
  return (
    <details className="mt-3 text-sm">
      <summary className="cursor-pointer text-xs text-muted-foreground transition-colors hover:text-foreground">Show as table</summary>
      <div className="mt-2 max-h-64 overflow-auto rounded-lg border">
        <table className="w-full text-left text-xs">
          <caption className="sr-only">{caption}</caption>
          <thead className="sticky top-0 bg-muted">
            <tr>
              {columns.map((c) => (
                <th key={c} scope="col" className="px-3 py-1.5 font-medium">
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.map((r, i) => (
              <tr key={i}>
                {r.map((cell, j) => (
                  <td key={j} className="px-3 py-1.5 tabular-nums">
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
