"use client";

import { useEffect, useRef } from "react";

/**
 * Makes the phone's Back button (and the browser's) close an overlay instead of leaving the page.
 * While mounted, the overlay owns one history entry (same URL; Next.js keeps its router state on
 * native pushState). Back pops it and calls onClose. Closing another way (✕, Escape) removes the
 * entry again, so history doesn't fill up with dead steps.
 */
export function useBackToClose(onClose: () => void) {
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });

  useEffect(() => {
    window.history.pushState({ teleOverlay: true }, "");
    let poppedByBack = false;
    const onPop = () => {
      // Still on an overlay entry (e.g. a remount in development): nothing to close.
      if ((window.history.state as { teleOverlay?: boolean } | null)?.teleOverlay) return;
      poppedByBack = true;
      close.current();
    };
    window.addEventListener("popstate", onPop);
    return () => {
      window.removeEventListener("popstate", onPop);
      if (!poppedByBack && (window.history.state as { teleOverlay?: boolean } | null)?.teleOverlay) window.history.back();
    };
  }, []);
}
