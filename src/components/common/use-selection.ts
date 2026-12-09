"use client";

import { useCallback, useRef, useState } from "react";

/**
 * Multi-select over an ordered list of ids.
 * `toggle(id, { range: true })` selects everything between the last
 * toggled item and this one (shift-click).
 */
export function useSelection(orderedIds: string[]) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const anchor = useRef<string | null>(null);

  const toggle = useCallback(
    (id: string, opts?: { range?: boolean }) => {
      setSelected((prev) => {
        const next = new Set(prev);
        const from = anchor.current ? orderedIds.indexOf(anchor.current) : -1;
        const to = orderedIds.indexOf(id);
        if (opts?.range && from >= 0 && to >= 0) {
          const [a, b] = from < to ? [from, to] : [to, from];
          for (let i = a; i <= b; i++) next.add(orderedIds[i]);
        } else if (next.has(id)) {
          next.delete(id);
        } else {
          next.add(id);
        }
        return next;
      });
      anchor.current = id;
    },
    [orderedIds],
  );

  const clear = useCallback(() => {
    setSelected(new Set());
    anchor.current = null;
  }, []);

  const setAll = useCallback((ids: string[]) => setSelected(new Set(ids)), []);

  // Ignore ids that are no longer in the list (deleted, moved away).
  const live = new Set([...selected].filter((id) => orderedIds.includes(id)));
  return { selected: live, count: live.size, selecting: live.size > 0, toggle, clear, setAll };
}

/** Pointer handlers that call `onLongPress` after a 450 ms touch hold. */
export function useLongPress(onLongPress: () => void) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fired = useRef(false);
  const cancel = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  return {
    /** True if the click that follows a long press should be ignored. */
    consumeClick: () => {
      const f = fired.current;
      fired.current = false;
      return f;
    },
    handlers: {
      onPointerDown: (e: React.PointerEvent) => {
        if (e.pointerType !== "touch") return;
        fired.current = false;
        cancel();
        timer.current = setTimeout(() => {
          fired.current = true;
          navigator.vibrate?.(10);
          onLongPress();
        }, 450);
      },
      onPointerUp: cancel,
      onPointerLeave: cancel,
      onPointerCancel: cancel,
      onContextMenu: (e: React.MouseEvent) => {
        if (fired.current) e.preventDefault();
      },
    },
  };
}
