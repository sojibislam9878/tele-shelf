"use client";

// A small framework for background jobs that walk the library in batches
// (Places: read GPS; People: find faces). One run at a time per job; it keeps
// going while you move around the app and stops when the tab closes.
import { create } from "zustand";

export type ScanState = { running: boolean; done: number; remaining: number | null; error: string | null };

export function createScanner<T>(job: {
  /** Next batch of work and how much is left in total (including this batch). */
  next: () => Promise<{ items: T[]; remaining: number }>;
  /** Process a batch; returns when the results are saved. */
  run: (items: T[]) => Promise<void>;
  /** Called after each batch (e.g. refresh queries). */
  onBatch?: () => void;
  /** Called after a run that finished on its own (not stopped, no error), with how many items it did. */
  onDone?: (processed: number) => Promise<void>;
}) {
  const useScan = create<ScanState>(() => ({ running: false, done: 0, remaining: null, error: null }));
  let stopRequested = false;

  async function start() {
    if (useScan.getState().running) return;
    stopRequested = false;
    useScan.setState({ running: true, error: null });
    let processed = 0;
    try {
      for (;;) {
        const { items, remaining } = await job.next();
        useScan.setState({ remaining });
        if (!items.length || stopRequested) break;
        await job.run(items);
        processed += items.length;
        useScan.setState((s) => ({ done: s.done + items.length, remaining: Math.max(0, remaining - items.length) }));
        job.onBatch?.();
      }
      if (!stopRequested) await job.onDone?.(processed);
    } catch (e) {
      console.error("[scan]", e);
      useScan.setState({ error: (e as Error).message });
    } finally {
      useScan.setState({ running: false });
    }
  }

  return { useScan, start, stop: () => void (stopRequested = true) };
}
