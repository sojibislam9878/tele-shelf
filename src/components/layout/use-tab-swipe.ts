"use client";

import { useRef } from "react";
import { usePathname, useRouter } from "next/navigation";

// Swipe left/right on a phone to move between the bottom-bar tabs (Photos, Collections,
// Files, …), switching instantly like tapping the bar (no slide animation: moving the page
// sideways disturbed the fixed bars on phones). Tapping the bar still works. Only a quick, clearly sideways swipe counts, and
// it's ignored where swipes already mean something else.

const MIN_DX = 70; // px sideways
const MAX_SLOPE = 0.5; // vertical movement allowed, as a share of the sideways movement
const MAX_MS = 600; // a swipe, not a slow drag
const EDGE = 24; // px from the screen edge: Android's own back gesture lives there

type Tab = { href: string };

/** True if the touch began somewhere that handles sideways swipes itself. */
function ownsSwipe(target: EventTarget | null) {
  for (let el = target as HTMLElement | null; el && el !== document.body; el = el.parentElement) {
    // The photo viewer and dialogs (they swipe between photos), maps, or anything marked.
    if (el.matches('[role="dialog"], [data-no-tab-swipe], .leaflet-container, input, textarea, select')) return true;
    const style = getComputedStyle(el);
    if ((style.overflowX === "auto" || style.overflowX === "scroll") && el.scrollWidth > el.clientWidth) return true;
  }
  return false;
}

export function useTabSwipe(tabs: Tab[]) {
  const router = useRouter();
  const pathname = usePathname();
  const start = useRef<{ x: number; y: number; t: number; target: EventTarget | null } | null>(null);

  // Which tab we're on: only on a tab's own page, not deeper (an album, a person…).
  const index = tabs.findIndex((t) => pathname === t.href);

  const onTouchStart = (e: React.TouchEvent) => {
    const touch = e.touches[0];
    const phone = window.matchMedia("(max-width: 767px)").matches;
    if (!phone || e.touches.length !== 1 || index < 0 || touch.clientX < EDGE || touch.clientX > window.innerWidth - EDGE) {
      start.current = null;
      return;
    }
    start.current = { x: touch.clientX, y: touch.clientY, t: performance.now(), target: e.target };
  };

  const onTouchEnd = (e: React.TouchEvent) => {
    const s = start.current;
    start.current = null;
    if (!s) return;
    const touch = e.changedTouches[0];
    const dx = touch.clientX - s.x;
    const dy = touch.clientY - s.y;
    if (Math.abs(dx) < MIN_DX || Math.abs(dy) > Math.abs(dx) * MAX_SLOPE || performance.now() - s.t > MAX_MS) return;
    if (ownsSwipe(s.target) || window.getSelection()?.toString()) return;
    const next = index + (dx < 0 ? 1 : -1); // swipe left = next tab, like turning a page
    if (next < 0 || next >= tabs.length) return;
    router.push(tabs[next].href);
  };

  return { onTouchStart, onTouchEnd };
}
